# The website

The website, at [app.fhmatchcentre.com](https://app.fhmatchcentre.com), is where results are published: umpires upload their matches, and anyone can see published results, by match and by club.

## For everyone

- **Matches**: published results, newest first, with the score, timeline, cards and statistics. Filter them by club, team, competition or venue.
- **Clubs**: each club's teams and their matches.
- **Search** (the box at the top, or the magnifying glass on a phone): finds clubs, teams, competitions, venues and matches at once. A match is found when each word you type is in a team's name, the venue or the competition.
- A match can be downloaded as a report (PDF), a spreadsheet (CSV) or data (JSON).

## For umpires

Register with your email address, in the phone app (**Create an account** on the sign-in screen) or here; there's no approval needed. Either way you'll get an email with a link to confirm your address, and you can sign in once you've followed it.

1. **Sign in on the phone app** too, with the same account.
2. **Upload** a match from its page in the phone app. Nothing is uploaded until you ask; if there's no signal, it goes as soon as there is. If a match from your watch still isn't uploaded 2 hours after it reached your phone, the app reminds you.
3. The match is a **draft** on the website: only you and your colleague can see it. **Publish** it from the phone or the website when you're happy with it: nothing is published until you do.
4. **Share** a published match with a link or QR code.

Both umpires on a match can edit it; the website keeps every revision. A match's **History**, at the bottom of its page, shows each change: who made it, when, from which app, and what changed (`Score: 2–1 → 2–2`, `Added: 50' Goal, Reading M1 #7`), as well as when it was published or unpublished.

Once you're signed in, the top of the page has a menu for each part of the site you look after: **Umpiring**, **Club** and **Admin**, as your account allows. On a phone they're all under the ☰ menu. Under **Umpiring**:

- **My matches**: your matches, with downloads of them all (below).
- **Upcoming**: matches you've set up ahead of time (below).
- **Appointments**, **Availability** and **My season**, if clubs appoint you to their fixtures. See [Club umpiring](guide/club-umpiring.md).

**My matches** lists your matches, with downloads of them all. Filter them by status, dates, club, team, competition and venue: pick a club to choose one of its teams, and type a competition or venue or pick it from the site's lists (any name containing what you type counts). The CSV download has the same filters. A match's **Edit** page has the same fixes as the phone app, for doing them at a desk: link each team to its club team, and type the venue and competition or pick them from the site's lists.

A match's page has **Add video** (or **Video**) and **Your review**, as in the [phone app](guide/phone.md#video). On the video page, play the video to each period's start and tap the clock button to use the time it's at, and do the same to move any goal or card to where it really is. Once a match has a video, its page shows it to everyone who can see the match, with **Key moments** to jump to each goal, card and missed stroke. Your review is only ever shown to you.

**Appointments** also has the **Dugout display** address: open it on a tablet by the pitch. See [The dugout display](guide/phone.md#the-dugout-display).

**Upcoming** is for setting matches up at a desk, as under **Upcoming** in the phone app, and lists the ones you've set up there too, once they have a day. **Plan a match** takes the day and kick-off, both teams with their colours and captains, the venue, the competition and the format: one of the watch's presets, **Other** for your own periods and breaks, or **As last set up on your phone**. The phone app adds it to its **Upcoming** list next time it opens (or pull down there), ready to send to the watch. Until it's sent, a change made here follows it to the phone; deleting it here takes it off the phone, and deleting it on the phone takes it off here. Matches leave the website's list once their day has gone.

## For clubs

Club admins have the **Club** menu: the club's matches, **Fixtures**, **Umpires**, **Teams** and **Webhooks**. They keep the club's **teams** up to date under **Teams** (or **Manage club** on the club's page): add and rename them. Umpires link a match's teams to these, which puts the match on the club's pages, and the phone app offers them as team names when an umpire sets up a match.

Club admins can also organise their club's umpiring under **Fixtures** and **Umpires**: a list of the club's umpires, its fixtures, and who's appointed to each. See [Club umpiring](guide/club-umpiring.md).

**Webhooks** post the club's results to a Slack, Discord or Microsoft Teams channel, or send them to the club's own website or another system, the moment they're published, and again whenever they change. See [Webhooks](technical/webhooks.md); whoever looks after the receiving end will need it.

Anyone can ask for a new club, or to be a club's admin, from their account page; an admin approves it.

## For admins

Admins have the **Admin** menu, whose **Overview** shows what's waiting. It has:

- **Club requests** and **Testing requests**: approve or turn them down. Both email the person who asked.
- **Users**: roles, a club admin's club, and accounts that have asked to be deleted.
- **Clubs and teams**, **Venues** and **Competitions**: add, rename, delete and merge duplicates (below), and each competition's umpire level.
- **Import**: many clubs and teams, venues or competitions at once (below).
- **All matches**: every match on the dashboard, drafts included.
- **Webhooks**: every club's webhooks, and competitions', which only admins can add (for a league's own results table, say). See [Webhooks](technical/webhooks.md).
- **Audit log**: every change made through the apps and the website, newest first: who made it, to what, and the details. Filter it by kind of record or action; pick a record to see everything that happened to it, or a person to see everything they did (also from **Their changes** on a user's page).

## Venues and competitions

The site keeps two lists that umpires pick from, apart from the clubs:

- **Venues**, the grounds matches are played at (e.g. `Banbury Road, Oxford`): offered when setting up a match in the phone app, and when editing one in the app or here. They aren't tied to a club, since clubs often share a ground.
- **Competitions**, the leagues and cups (e.g. `South League Premier`): offered when setting up a match in the phone app, and when editing one in the app or here.

The site's lists of clubs, teams, venues and competitions are refreshed every minute, so one added from the phone app shows on the website within a minute; changes made on the website show straight away.

Umpires add one that's missing as they go: typing a name the list doesn't have offers **Add “…” as a new venue** (or competition), in the phone app and on a match's **Edit** page. Adding one that's already there, in different capitals, just picks that one. Admins tidy the lists under **Admin → Venues** and **Admin → Competitions**: add, rename and delete. **Admin → Competitions** also sets the umpire level each competition asks for, which clubs see when they appoint (see [Club umpiring](guide/club-umpiring.md?id=for-admins)). A match keeps its venue and competition as text, so renaming or deleting one doesn't change matches already played.

**Merge duplicates**, on the same pages, is for two names for one thing (`Banbury Rd` and `Banbury Road, Oxford`): pick the duplicate and the one to keep. Matches with the duplicate's name, in any capitals, take the kept one's, and the duplicate is deleted. Clubs and teams merge the same way: under **Admin → Clubs**, a duplicate club's teams, club admins and logo move to the club you keep (a team with the same name there is merged into it), and on a club's page, a duplicate team's matches are linked to the team you keep. Each changed match gets a new revision, so its edit history shows the change and phones pick it up.

## Importing from a spreadsheet

To start a league or season, **Admin → Import** adds many at once from a CSV file (save the spreadsheet as CSV), or rows pasted in:

- **Clubs and teams**: columns `club` and `team`, one row per team. A row with only a club adds just the club.
- **Venues** or **Competitions**: one column, `name`.

A heading row is optional. **Preview** shows what would be added, how many rows are already on the site (matched in any capitals) and any rows that can't be imported, by their line in the file. **Import** then adds them. Nothing already there is changed, so importing the same file twice is safe.
