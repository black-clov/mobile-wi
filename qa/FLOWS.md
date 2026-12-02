# WIRKY Connect – flows to test

App in **French** (default). Account: `${WIRKY_TEST_EMAIL}` / `${WIRKY_TEST_PASSWORD}` (TEST_ACCOUNTS.md).
Labels below are the exact visible texts. Bottom tabs: `Accueil`, `Demandes`, `Événements`, `Clubs`, `Profil`.
Typed data is ASCII only. "Logged in" means the bottom tabs are visible; if the `Connexion` screen shows
instead, log in first (flow 2).

## 1. Login with a wrong password is refused

- Preconditions: fresh install (app data cleared).
- Steps: 1. Tap the `Email` field, type `${WIRKY_TEST_EMAIL}`. 2. Tap the `Mot de passe` field, type
  `wrongpass123`. 3. Tap `Se connecter`.
- Expected: the text `Email ou mot de passe incorrect.` is visible; the `Connexion` screen stays.
- Cleanup: none.

## 2. Login

- Preconditions: fresh install.
- Steps: 1. Type `${WIRKY_TEST_EMAIL}` in `Email`. 2. Type `${WIRKY_TEST_PASSWORD}` in `Mot de passe`. 3. Tap `Se connecter`. 4. If a screen titled `Vos données` appears, tap `J'ai lu et j'accepte`.
- Expected: the bottom tabs `Accueil`, `Demandes`, `Événements`, `Clubs`, `Profil` are visible, and the
  feed shows a post by `Leila Haddad`.
- Cleanup: none (the session stays for the next flows).

## 3. Answer a football match (« Je viens » / « Je ne viens pas »)

- Preconditions: logged in. In the demo data, Omar already answered `Je viens` to `Match à cinq`.
- Steps: 1. Tap the `Clubs` tab. 2. Tap `Voir le club · Club football`. 3. Scroll to `Match à cinq`. 4. Tap `Je ne viens pas · Match à cinq`. 5. Tap `Je viens · Match à cinq`.
- Expected: the match shows a pitch with `Équipe A · 1/5` and `Équipe B · 1/5` (5-a-side). After step 4, the
  first name `Omar` is listed under `Je ne viens pas` and its count is `1`, and the pitch shows `Équipe A · 1/5`
  and `Équipe B · 0/5`; after step 5, once the screen settles, `Omar` is listed under `Je viens` again and the
  pitch is back to `Équipe A · 1/5` and `Équipe B · 1/5`.
- Cleanup: step 5 restores the original answer.

## 4. A club leader proposes a match, then cancels it

- Preconditions: logged in (the account leads the football club).
- Steps: 1. `Clubs` tab → `Voir le club · Club football`. (scroll to the top if needed: the page keeps its scroll position). 2. Tap `Proposer un match ou une session`. 3. `Titre`: `Match du soir QA`. 4. `Date (AAAA-MM-JJ)`: the date 7 days from today, e.g. `2026-12-08`. 5. `Heure (HH:MM)`: `20:30`. 6. `Lieu`: `Terrain a cinq Casablanca`. 7. `Joueurs par équipe (facultatif)`: `5`. 8. Tap `Proposer aux membres`. 9. On the club page, tap `Annuler ce créneau · Match du soir QA`. 10. `Motif de l’annulation`: `Terrain indisponible`. 11. Tap `Confirmer l’annulation`.
- Expected: after step 8, `Match du soir QA` is on the club page with its date and the time `20:30`,
  `0 / 10 places`, an empty pitch (`Équipe A · 0/5`, `Équipe B · 0/5`) and, for the organizer, `Réponses des
membres` with `Sans réponse : 3`; after step 11, the label `Annulé` and the text `Terrain indisponible` are
  shown on that match.
- Cleanup: the match is cancelled (step 11). It stays listed as cancelled until the next re-seed.

## 5. A club leader posts club news, then deletes it

- Preconditions: logged in.
- Steps: 1. `Clubs` → `Voir le club · Club football`. (scroll to the top if needed: the page keeps its scroll position). 2. Tap `Publier une actu du club`. 3. `Message`: `Entrainement jeudi a 19h au terrain habituel`. 4. Tap `Publier`. 5. Tap `Supprimer mon actu`.
- Expected: after step 4, the post with that message is shown; after step 5, the `Clubs WIRKY` screen is
  shown and the message is gone.
- Cleanup: step 5.

## 6. Register for an event, then cancel

- Preconditions: logged in; the account is not registered for `Ftour du Ramadan` (demo data).
- Steps: 1. `Événements` tab. 2. Tap the card starting with `Ftour du Ramadan`. 3. Tap `Je m’inscris`. 4. Tap `Je ne peux plus venir`. 5. Go back to the `Événements` tab.
- Expected: after step 3, the button `Je ne peux plus venir` is visible; after step 4, `Je m’inscris` is
  visible again; after step 5, the `Ftour du Ramadan` card does not say `J’y vais`.
- Cleanup: step 4.

## 7. See my tombola ticket

- Preconditions: logged in.
- Steps: 1. `Événements` tab. 2. Tap `Tombola de fin d’année, Ticket 0001`.
- Expected: `Vous participez, Omar !` and the ticket number `0001` are visible, with the prize list
  (`Une tablette (lot de démonstration)`).
- Cleanup: none.

## 8. Get an employment certificate (attestation de travail)

- Preconditions: logged in.
- Steps: 1. `Demandes` tab. 2. Tap the item starting with `Attestation de travail`. 3. Tap
  `Générer mon attestation`.
- Expected: `Votre document est prêt` and a reference like `Référence D-2026-0001` are visible, with a
  button `Ouvrir le PDF`.
- Cleanup: none possible in the app (the request stays in "Mes demandes" until the next re-seed).

## 9. Welcome a new joiner with a comment, then delete it

- Preconditions: logged in.
- Steps: 1. `Accueil` tab. 2. On the post about `Yassine Berrada`, tap `Dire bienvenue`. 3. In `Écrire un message de bienvenue…`, type `Bienvenue Yassine, a bientot`. 4. Tap `Envoyer`. 5. Tap `Supprimer · Bienvenue Yassine, a bientot`.
- Expected: after step 4, the comment `Bienvenue Yassine, a bientot` is listed under the post with the
  name `Omar Chraibi`; after step 5, it is gone.
- Cleanup: step 5.

## 10. Write to my HR contact

- Preconditions: logged in.
- Steps: 1. `Profil` tab. 2. Tap `Écrire à mon contact RH`. 3. In `Écrire un message…`, type
  `Bonjour, ou dois-je deposer mon badge ?`. 4. Tap `Envoyer`.
- Expected: the message is shown in the conversation, marked as sent by you (`Vous · …`).
- Cleanup: none possible in the app (messages stay until the next re-seed).

## 11. Change my phone number, then put it back

- Preconditions: logged in; phone is `+212 600 00 00 00` (demo data).
- Steps: 1. `Profil` tab. 2. Clear the `Téléphone` field, type `0600000000`. 3. Tap
  `Enregistrer le téléphone`. 4. Clear `Téléphone` again, type `+212 600 00 00 00`. 5. Tap
  `Enregistrer le téléphone`.
- Expected: after steps 3 and 5, the text `Enregistré.` is visible and the field shows the new value.
- Cleanup: steps 4–5.

## 12. Switch the language to English and back

- Preconditions: logged in, app in French.
- Steps: 1. `Profil` tab. 2. Scroll to `Langue`, tap `English`. 3. Tap `Français`.
- Expected: after step 2, the tabs read `Home`, `Requests`, `Events`, `Clubs`, `Profile`; after step 3,
  they read `Accueil`, `Demandes`, `Événements`, `Clubs`, `Profil`.
- Cleanup: step 3.

## 13. Open the notifications

- Preconditions: logged in.
- Steps: 1. `Accueil` tab. 2. Tap the bell `Notifications` at the top right.
- Expected: a screen titled `Notifications` with a list (or an empty-state message), no error.
- Cleanup: none.

## 14. Join a club, then leave it

- Preconditions: logged in; the account is not a member of `Club running`.
- Steps: 1. `Clubs` tab. 2. Tap `Rejoindre · Club running`. 3. On the club page, tap
  `Quitter le club · Club running`.
- Expected: after step 2, the `Club running` page shows `Quitter le club`; after step 3, it shows
  `Rejoindre`.
- Cleanup: step 3.

## 15. Log out

- Preconditions: logged in.
- Steps: 1. `Profil` tab. 2. Scroll down, tap `Se déconnecter`.
- Expected: the `Connexion` screen with `Se connecter`.
- Cleanup: none.

## 16. Ask for my account to be deleted (manual only, not in the suite)

`Profil` → `Demander la suppression du compte` sends a real request to HR, who delete the data within 30 days
(Moroccan law 09-08). It cannot be undone in the app and would block other runs: run it only by hand, on a
spare account, and tell the WIRKY team.
