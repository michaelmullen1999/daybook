# Daybook 🐼

Deborah's app for looking after Brian. It replaces the post-it notes and Google Docs.

**Open it:** https://michaelmullen1999.github.io/daybook/

Everything runs on Portland, Oregon time. Deborah, Nicole and Levi all see the same information, kept in sync.

## What it does
Redesigned in November 2026 from Nicole's notes after talking with Deborah. Made for the iPad held sideways, and works on an iPhone.
- **Calendar:** appointments copied from Deborah's **Apple Calendar** (her iPad calendar is the master). Tag each one **BG** (Brian, green), **DW** (Deborah, purple) or **BG & DW** (both, orange). Tap **Directions** for Google Maps. **On the TV now** shows today's schedule as the TV shows it, and each appointment has a **Show on TV** switch (on unless switched off). Several Apple calendars can be linked (Settings → Apple calendars, each with a name); Daybook joins them into one, and each appointment says which calendar it came from.
- **Medications:** A–Z lists, tick boxes for **Morning, Noon, Evening and Bed**. Optional amount and dose (or N/A), how many are left, and a warning when they run low. Switch a medicine off when he stops it: past ticks are kept. **Skip** a dose with a note why (fell asleep, exam coming up…), and plan skips ahead with the day buttons. Skipped doses don't count as taken, don't use up stock and don't send reminders.
- **Health:** activity, blood pressure, Diabetes Care, food, water and weight (A–Z, opens on Activity). Date and time fill in by themselves and can be changed. Edit past entries. A report for any measure and dates, with a chart, to print or share. Blood pressure, blood sugar and water show High / In range / Low areas; the limits are set with **Change high and low** (use his doctor's numbers). Charts can be hidden.
- **TV fits everything:** every appointment meant for the TV, the top to-do and every completed task are shown (no "+ more"). Normal size when it fits; otherwise the gaps between lines close up (down to half), then the writing gets smaller until it all fits.
- **TV states:** Normal; **Message** (header → TV message: a yellow line "Message from Deborah: …" above the schedule, switched on and off, with who it's from); **Alert** (full screen, wins over a message).
- **Note dates:** every note has the date (and time, which can be blank) it happened, shown on the card. Typed notes start with now; a photo's words are searched for when the message was written or sent (e.g. "Sent: 12/3/26 10:45 AM") and fill them in, marked "Filled in from the photo. Check it." Older notes use when they were saved. Notes are newest first by that date, pinned on top; search also finds dates (12/3, 3 Dec).
- **Linked to-dos:** a task can be linked (Edit → Link) to Health (blood pressure readings between two times) or to Medications (chosen doses: medicine + time of day; each dose belongs to one task). A reading in the window, or all its doses taken, ticks it for that day; all doses skipped skips it. Ticking it by hand marks its doses taken (after a confirmation), or offers to add a missing reading or check off anyway. Unticking never removes readings or medicine ticks. Skipping a medicine-linked task skips its doses in Medications too, with the same reason (doses already ticked or skipped are left alone), and putting the task back puts those doses back. Tasks the person skipped stay skipped. Unlinked tasks work as before.
- **Diabetes Care** (in Health): one form for a blood sugar reading, insulin given, or both, with When (suggested from the time). A low (below the low line, or "This was a low") also takes what he did and the reading afterwards. One report: average / lowest / highest, high / in range / low, insulin doses and units, the chart, and every entry by day with that day's insulin. A banner at the top shows today's insulin and when the last dose was given. 0 units counts as a reading, not a dose. Older Blood sugar, Insulin and Low entries are kept as they were and shown once each.
- **Medications** has three parts:
  - **Log:** one day at a time. *Today*, the arrows, or tap the date to pick any day. Past days can still be ticked (marked *ticked later*); future days can be skipped ahead. The side shows that day's skipped doses and their reasons.
  - **List & inventory:** every medicine with how many, dose, when, notes and supply, with Update supply, Edit and a Taking now switch. *Medication list to print or share*, *Add a medicine* and *Dose times* are at the top.
  - **Reports:** any dates (or last 7 / 30 days / 3 months): doses taken, doses skipped (with reasons), or one medicine day by day (taken, skipped, not ticked). Print or share.
- **Skipping a medicine:** each skipped time has its own reason, which can be changed later. **Skipped doses** on the Medications page lists planned skips and the last 2 weeks.
- **To-do:** a priority list for each day. Drag to reorder. Each task is **BG** (Brian's: can show on the TV) or **DW** (Deborah's: app only); the TV shows the top BG task. Ticked ones move to Completed. Repeating tasks show on every day they're due (an "every day" one every day), without waiting for the last one to be ticked; ticking one ticks just that day. **Skip** a repeating task for one or more days (for example tonight and tomorrow) with a note why.
- **Shopping:** tick items when bought; they move to Recently bought, with **Add again**.
- **Notes:** post-it notes, pinned ones at the top, search, done notes tucked away. **Add photo** (a letter, label or prescription) and Daybook types out the words on the device itself: nothing is sent anywhere (tesseract.js, in `family/ocr`). Best on printed text; check handwriting before saving.
- **TV alert:** a switch at the top of every screen puts a message on the TV in big letters.
- **Settings:** Apple Calendar link, TV, reminders, who can use the app, backup, light or dark.

The old Diary, Care info, Emergency and Doctor report screens were removed (Notes came back as its own tab). Their data is still kept, and **Settings → Download everything** saves it all.

## Put it on Deborah's iPad or iPhone (2 minutes)
1. Open **https://michaelmullen1999.github.io/daybook/** in **Safari**.
2. Tap **Share** (the square with the arrow), then **Add to Home Screen**, then **Add**.
3. Open **Daybook** from the home screen. It has the panda icon.
4. Tap **Sign in with Google** and use her Gmail.

The home-screen app has its own sign-in, so she must sign in from the home-screen icon once, even if she's already signed in to Safari.

**Before she signs in:** Mick (mickmullen1999@gmail.com) must add her Gmail under **Settings → Family who can use this app**.

## On a PC (Nicole, Levi)
Open the same link in Chrome or Edge and sign in with Google. Bookmark it. Chrome and Edge can also install it as an app, from the install icon in the address bar.

## TV calendar
A separate screen for the TV, at **https://michaelmullen1999.github.io/daybook/tv**. It follows Nicole's design: the day, date and time, weather for ZIP 97008, Beaverton (°F, wind, humidity, air quality), today's schedule (struck through once done) and to-dos (with what's been completed today), and the week, Sunday to Saturday, with an X through finished days.

- **Alert:** in Daybook, write it with **Edit** next to **TV alert** at the top, and use the switch to put it on or take it off the TV. The TV shows it in big capitals instead of the schedule and week.
- **Always dark** (Brian is sensitive to light).
- **Schedule** comes from the Apple Calendar copy, with the BG / DW tags. **To Do Next** shows the number 1 task, plus any other BG task switched to **TV** in the To-do list (in order, numbered; the first bright, the rest grey until they move up).

- **Read-only.** Deborah's app is the master: everything is added and changed there, and the TV updates by itself.
- **More than one TV:** connect each one with its own code. They all show the same screen.
- **Where it runs:**
  - **Onn box, or a smart TV with Google TV / Android TV (Sony, TCL, Hisense…):** the **Daybook TV app** (`firetv/` in this repo, installed with Downloader from `michaelmullen1999.github.io/daybook/tv.apk`). Best option: it keeps the screen on, is always full screen, opens by itself when the box turns on (once "Display over other apps" is allowed), and recovers if the box runs low on memory. Setup steps for the family: the "Daybook TV on the Onn box" doc.
  - **Other smart TVs (Samsung, LG):** they can't install our app, so open the TV link in the TV's own web browser. Works, down to 2017 Samsung TVs, but TV browsers may sleep after a while.
  - **Fire TV:** the app works on Fire OS sticks (4K Max, older 4K/4K Plus), not on the new Vega OS sticks (no sideloading).
- **To connect it:** the app or the TV link shows a 6-letter code. In Daybook, go to **Settings → Connect a TV** and type the code.
- It dims from 10 pm to 6 am, shifts a few pixels now and then to protect the screen, and reloads itself at 3 am to pick up updates.
- It never shows notes, the diary or care info.

## Apple Calendar
On the iPad: **Calendar → Calendars → ⓘ next to her calendar → Public Calendar → Share Link**. Paste the link in **Daybook → Settings → Apple Calendar**. Levi's deck server copies the appointments every 10 minutes (the last 2 weeks and the next 4 months). It only reads: nothing is ever changed in her calendar. Anyone with the link can see that calendar, so keep it private.

## Reminders
Turn them on per device in **Settings → Reminders on this device** (on iPad and iPhone, only in the home-screen app). Levi's deck server sends them every 5 minutes: medicine times (and a nudge an hour later if not ticked), appointments the evening before and 2 hours before, and low supply around 9 am. The old GitHub reminder timer is retired.

## Updates
Changes made on GitHub rebuild the app automatically in about 5 minutes. Everyone gets them next time they open it.

## Technical notes
- Firebase project `brian-daybook-8f784` (owner mickmullen1999@gmail.com), free plan.
- Database rules are in `firestore.rules`. If you change them, paste them into Firebase → Firestore → Rules → Publish.
- Brian's own Android app (`/me/`, APK) is retired. The code still builds but isn't needed.
