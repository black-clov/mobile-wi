# WIRKY Connect – app info

| Item                    | Value                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App name                | WIRKY Connect                                                                                                                                                                 |
| Package (applicationId) | `com.wirkygroup.connect`                                                                                                                                                      |
| Version                 | `0.2.0`, builds `11`, `12` and `13` (`wirky-connect-b11.apk`, `-b12`, `-b13`): one test run per APK. Copy the APK under test to `apps/wirky-connect.apk` (path used by `01_…yaml`). |
| minSdk / targetSdk      | 24 / 36                                                                                                                                                                       |
| ABIs in the APK         | arm64-v8a, x86_64 (one universal APK)                                                                                                                                         |
| Languages               | French (default, always shown on first launch) and English (switch: `FR` / `EN` on the login screen, `Français` / `English` in Profil). No right-to-left language yet.        |
| Backend                 | **Staging** on Railway: `https://api-production-b6f3664a.up.railway.app`. Demo data only, never production.                                                                   |
| Users                   | Collaborators of WIRKY Group (Morocco). Accounts are created by HR: there is no sign-up.                                                                                      |

## What the app does

An intranet for WIRKY collaborators, next to BoondManager:

- **Accueil**: company feed (welcome posts with reactions and comments, announcements).
- **Demandes**: HR, IT and admin requests; the employment certificate (attestation de travail) is a PDF made in seconds.
- **Événements**: events with places and a waiting list; the end-of-year tombola.
- **Clubs**: football, gaming, running. Members answer each match with « Je viens » / « Je ne viens pas »; club leaders propose and cancel matches and post club news.
- **Profil**: profile photo, phone, notifications, password, language, my data, log out.
- A chat with the person's HR contact, and a notification centre (bell on Accueil).

## Screens and states

- Loading: a spinner with the text "Chargement…".
- Page errors: a message and a "Réessayer" button.
- Action errors: a specific message in French, e.g. "Email ou mot de passe incorrect."; no answer from the
  server shows "Pas de connexion au serveur. Vérifiez votre connexion, puis réessayez."
- No FLAG_SECURE, no looping animations, no rating or promo pop-ups. Android asks for camera and photo
  permissions only when a document or photo is added.

## How to build the APK

From the repository, on a machine with the Android SDK and JDK 17+ (Android Studio's `jbr` works):

```powershell
cd apps/mobile
$env:EXPO_PUBLIC_API_URL = 'https://<api domain>'   # the staging backend
$env:EXPO_NO_METRO_WORKSPACE_ROOT = '1'             # monorepo: bundle from the app folder
npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
# → apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

The release APK is signed with the debug key (test builds only). Details: `infra/railway/README.md`.
