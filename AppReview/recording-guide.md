# Filming the App Review recording on the iPad

`draft-recording.mp4` (2 min 31 s) shows the same steps, so watch it once first. It is the web version at iPad size: on the iPad you will also see the keyboard, and a **Share code** button instead of **Copy link**. Take it slower than the draft.

## Get ready

1. Update the iPad to the latest iPadOS, and install the new build from TestFlight.
2. If the app was already installed, delete it first, so it opens signed out.
3. Have an email address ready that has no account in the app. **The recording deletes this account**, so don't use Apple's reviewer account or your own.
4. Turn on Do Not Disturb, and hold the iPad upright.
5. Add Screen Recording to Control Centre if it isn't there. Leave the microphone off.
6. Have a pen ready to write down the club code in step 4.

## Film it

Start the screen recording from the Home Screen, **then** open the app. Apple asks for the launch to be in the video. The draft starts with the app already open.

| Step | Draft | What to do |
|---|---|---|
| 1. Create an account | 0:03 | Under **I run book clubs**, tap **Create an account**. Fill in name, email and password, then **Create account**. |
| 2. Open the demo | 0:14 | Tap **Explore a demo library**. |
| 3. Staff features | 0:19 | **Preferences:** scroll through the clubs' votes. |
| | 0:25 | **Schedule > Conflicts:** open the *Hear me roar* clash, then close the panel with its cross. |
| | 0:36 | Tap Harbour Readers' *Hear me roar* meeting (March 2027 in the draft; the demo's dates follow the day you film). **Edit meeting**, tap the book, choose *Everyone on this train is a suspect* and its kit, then **Save selection**. |
| | 0:50 | Close **both** the editor and the details panel beneath it. Tap **Publish changes** and wait for "Members now see the updated schedule". |
| | 0:59 | **Circulation:** open an available kit and tap **Pick up**. |
| 4. Join as a member | 1:10 | **Clubs > Harbour Readers:** write down the code. Close the panel. |
| | 1:15 | Person icon (top right) > **Sign out**. Under **I have a code**, enter the code and tap **Continue**. |
| | 1:23 | Pause here, so the names and **Report a concern** can be seen. Type *Test Member* and tap **Join Harbour Readers**. |
| 5. Member features | 1:30 | You arrive on **Home** (the draft goes straight to the next page). Open **Preferences** and add three books. Open **Schedule** and scroll. |
| 6. Report | 1:46 | Person icon > **Report a concern**. Tap it so the email opens, then cancel the email and return to the app. |
| 7. Block | 1:55 | Sign out, and sign in again with the account from step 1. |
| | 2:04 | **Admin > Members and staff:** choose *Test Member*, tap **Remove and block**, then **Confirm remove and block**. Wait for the green message. |
| 8. Delete the account | 2:18 | Person icon > **Delete account**. Read the review, enter the password, type DELETE, then **Permanently delete account**. Wait for "Your account has been deleted." |

Stop the recording.

## Check it before you send it

- It starts before the app opens, and ends on "Your account has been deleted."
- It shows no notifications, passwords or personal emails that you don't want Apple to see.
- Mail shows your own address when the report email opens. Use a mail account you are happy to show.

## Make the draft again

From the repository root. It needs Chrome, ffmpeg and PostgreSQL 17, and uses only made-up data on this computer.

```powershell
node --import tsx scripts/about-screenshots/review-story.ts --fresh
```
