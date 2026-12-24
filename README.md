# Aptly Clinic (mobile)

The React Native app for clinic staff, managers and doctors who use
[Aptly Care](https://aptly.care). It runs the live queue, appointments,
payments, leave and patient records for a clinic.

- Android package: `com.aptly.aptlyclinic`
- React Native 0.87, React 19, TypeScript

## Contents

- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Features](#features)
- [How the app talks to the API](#how-the-app-talks-to-the-api)
- [Clinic feature switches](#clinic-feature-switches)
- [Known gaps](#known-gaps)

## Getting started

You need Node 22.11 or later and a working React Native setup for Android
and/or iOS. If you haven't set one up, follow
[Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment).

```sh
npm install

# iOS only: install the native pods
cd ios && bundle install && bundle exec pod install && cd ..
```

Start Metro in one terminal:

```sh
npm start
```

Then build and launch the app in another:

```sh
npm run android   # Android emulator or a connected device
npm run ios       # iOS simulator
```

The first Android build takes several minutes. After that, code changes
reload live through Metro.

To start an Android emulator from the command line:

```sh
~/Library/Android/sdk/emulator/emulator -list-avds
~/Library/Android/sdk/emulator/emulator -avd <name>
```

### Checks

```sh
npx tsc --noEmit   # type check
npm run lint       # ESLint
npm test           # Jest
```

## Configuration

The API base URL is set in [`src/config.ts`](src/config.ts). Change it there,
not in the service code.

| Environment | `API_BASE_URL` |
| --- | --- |
| Production | `https://api.aptly.care/api` |
| Dev server | `https://aptly-server.onrender.com/api` |
| Local server, from the Android emulator | `http://10.0.2.2:8000/api` |
| Local server, from the iOS simulator | `http://localhost:8000/api` |

`10.0.2.2` is how the Android emulator reaches `localhost` on your computer.
**Set the URL back to production before making a release build.**

Push notifications use Firebase. The config files are
`android/app/google-services.json` and `ios/AptlyClinic/GoogleService-Info.plist`.

## Project structure

```
App.tsx                      Providers (app state, feature switches) and navigation
src/
  config.ts                  API base URL
  context/
    AppContext.tsx           Login tokens, active clinic and role, doctor, metadata
    FeaturesContext.tsx      Clinic feature switches and payment roles
  navigation/
    RootNavigator.tsx        Auth → select profile / create clinic → main tabs
    types.ts                 Route params
  services/
    api.ts                   Every API call (axios), token refresh, queue stream
    errors.ts                Reads the server's error shape
    types.ts                 Request and response types
  screens/
    auth/                    Login, set password, create clinic
    main/                    Dashboard, queue, appointments, doctors, patients,
                             leave, doctor profile, patient visit history,
                             notifications, settings, select profile
  components/
    ui.tsx                   Bottom sheet, buttons, chips, fields, date picker
    tokens/                  Token action sheets (see below)
    leaves/                  Leave card, apply/edit form, leave actions
  utils/format.ts            Dates, age, money, token status and payment labels
```

## Features

What each user sees depends on their role (manager, staff or doctor) and on
the clinic's [feature switches](#clinic-feature-switches).

### Queue

The live queue for each doctor and session today. It updates through a
server-sent event stream (`/appointments/queue`).

- Start, close and reopen a session.
- Next token, skip, instant pause and scheduled pause.
- Each token shows its payment status and a **Follow-up** tag when it has one.
- The doctor card shows today's payment totals: collected, paid, unpaid and
  refunds due.
- The **⋯** button on a token opens its actions (see below).

### Appointments

Appointments by date (today, tomorrow, this week, a range, or all), with
search and a status filter. Managers and staff can book a new appointment
from the **+** button. Tap a card, then **Manage token**, for the token's
actions.

### Token actions

One menu, used by both the queue and the appointments list, holds everything
you can do to a token. It only offers what the token's status, the user's role
and the clinic's switches allow.

| Action | What it does |
| --- | --- |
| Status | Call in, mark done, skip, or move back to waiting |
| Cancel | Pick a reason. For a paid token, also choose to refund, carry the money to the next visit, or keep it for another reason |
| Payment | Mark paid (cash, UPI or card), mark unpaid, refund, undo a refund, pay with carried credit, or keep the money on a cancelled token |
| Reschedule | Move the token to another date and session. The old token is cancelled and any payment moves with it |
| Follow-up | Check the follow-up price, then book it. Users who can mark payments can change the fee |
| Edit patient | Change the name, age or gender. The phone number can't be changed |
| Visit history | Open the patient's visit history |

Token status changes follow the server's rules:

| From | Allowed to |
| --- | --- |
| pending | ongoing, skipped, cancelled |
| ongoing | done, skipped, cancelled |
| skipped | pending, ongoing, cancelled |
| done / cancelled | nothing (final) |

**Age** is entered as years.months, the same as on the web: `34` is 34 years,
`3.2` is 3 years 2 months, and `0.8` is 8 months. Babies under one show their
age in months.

### Leave

Open it from **Settings → Leave management** (doctors see **My leave**).

- Filter by status and search by doctor.
- Apply for leave: full days or a half day (morning or afternoon).
  - A manager's leave is approved straight away.
  - A doctor's leave starts as Pending.
- Managers approve or reject (with an optional reason).
- Edit, cancel or delete, depending on the leave's status.

### Doctor profile

Tap a doctor on the Doctors tab. Doctors can reach their own profile from
**Settings → My profile & schedule**. It shows:

- Details, qualifications and fee.
- The weekly schedule at this clinic.
- Leave history. Managers can add leave from here.

### Patient visit history

Opened from a token's actions. It shows:

- A summary: visits, upcoming, cancelled and missed visits, first, last and
  next visit, and payment totals.
- The visits themselves, filtered by All, Upcoming, Past or Cancelled.

A **Missed** visit is a pending token from an earlier day that was never seen.

### Create clinic

A new account with no clinic is taken to the Create Clinic form after login.
On success the app loads the user's clinics, switches to the new one and
opens the main screen.

## How the app talks to the API

- **Auth.** Every request sends `Authorization: Bearer <accessToken>`. The
  active clinic comes from the token, which `POST /auth/switch-context` sets.
  - On a 401 the app refreshes the token once and retries.
  - If the refresh also fails, it signs the user out.
- **Responses** look like `{ success, data, pagination? }`. Lists page with
  `?page=1&limit=20`.
- **Errors** look like `{ success: false, message, errors?, code? }`.
  `parseApiError()` in [`src/services/errors.ts`](src/services/errors.ts)
  turns any failed call into that shape.
  - `message` is shown to the user as it is, because the server writes it for
    people to read.
  - Each item in `errors[]` is shown under its form field.
  - `code` decides what the app does. For example, `FEATURE_DISABLED` reloads
    the feature switches so the feature disappears.
  - A 404 means the record no longer exists, so the list is refreshed.
  - A 403 means the user's role isn't allowed. The server's message says so.

## Clinic feature switches

Clinics switch features on and off from the web.
[`FeaturesContext`](src/context/FeaturesContext.tsx) loads
`GET /clinics/me/features`:

- after login;
- after switching clinic;
- when the app comes back to the foreground;
- whenever the server returns `FEATURE_DISABLED`.

Anything switched off is hidden: tabs, buttons and token actions.

The rules:

- A key that isn't in the list counts as **on**.
- The exceptions are `booking.unconfirmed` and `clinicPhotos`, which are on
  only when the value is exactly `true`.
- A child key such as `queue.skip` is off whenever its parent (`queue`) is off.

In code:

```tsx
const { isOn, canMarkPayments } = useFeatures();

if (isOn('appointments.reschedule')) { /* show Reschedule */ }
```

`canMarkPayments` is true only when `payments` is on and the user's role is in
`paymentRoles` from `GET /clinics/me/payment-settings`. Payment buttons only
show when it is true.

| Key | Controls |
| --- | --- |
| `dashboard`, `queue`, `appointments`, `doctors`, `patients` | The matching tab |
| `queue.skip`, `queue.instantPause`, `queue.scheduledPause` | Queue buttons |
| `appointments.reschedule` | Reschedule action |
| `patients.history` | Visit history |
| `doctors.schedules` | Weekly schedule on the doctor profile |
| `leave` | Leave screen and leave history |
| `booking` | The book-appointment button |
| `editPatient` | Edit patient action |
| `payments`, `payments.refunds`, `payments.credits` | Payment tags, totals and actions |
| `followUps` | Follow-up action |

## Known gaps

- **Unconfirmed bookings** (`booking.unconfirmed`) are not built yet. The spec
  for them will come separately.
- **Create Clinic can't upload a logo.** The app has no image-picker library
  yet. Latitude and longitude are typed in by hand.
- **The Jest test fails to start** because `react-native-gesture-handler` has
  no native mock in the test setup.
