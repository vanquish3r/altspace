# Easy Voting System — Altspace / Banter Snippet

Ask the room a question. A vote pops up in front of every player (YES / NO, or up to 6 answers of your own), with a timer, a live "X of Y voted" count, and results that grow as animated bars. Admins run it from a panel on a stand where the snippet is placed.

## Quick Use

### Option 1: Via `BSSnippet` in Unity
1. Create an empty GameObject at `(0, 0, 0)` with rotation `(0, 0, 0)` and scale `(1, 1, 1)`.
2. Click **Add Component > BS > Snippet**.
3. Enter the slug `vote` and press Enter.
4. Adjust **Position** (default `0 0 3`) and **Rotation** in the Inspector, or drag the Scene view position handle.

### Option 2: Paste directly into `Assets/WebRoot/index.html`
Add this inside `<body>` (between `<!-- snippet section -->` and `<!-- end snippet section -->` if you use Unity's `BSSnippet` sync):

```html
<bs-snippet name="vote" title="Easy Voting System"
  description="Ask the room a question: a vote pops up in front of everyone (YES / NO or up to 6 answers), with a timer and animated result bars. Or run a survey that stays open for hours, so everyone answers at their own pace. Settings: position and rotation (x y z) place the admin stand. questions: one per line or split by ; with answers after | split by commas (no answers = YES / NO). questions-url: link to a text file, JSON file or Google Sheet CSV. duration: vote length in seconds, 0 = no limit (default 30). theme: cyan, blue, violet, pink, orange, gold, green or silver (default cyan). auto-result: on / off, show the bars when the timer runs out (default on). auto-end: on / off, end the vote once everyone has voted (default on). show-choices: on / off, admins see who voted what (default on). admin-panel: admins / everyone, who gets the admin panel (default admins). mode: live / survey (default live). survey-length: 1, 6, 12 or 24 hours (default 24). results-after-vote: on / off, everyone sees a question's results once they've answered it (default on). results-at-close: on / off, everyone sees the results when the survey closes (default on)."
  script="https://vanquish3r.github.io/altspace/snippets/easy-voting-system/easy-voting-system.js"
  single="true"
  position="0 0 3"
  rotation="0 0 0"
  duration="30"
  theme="cyan"
  auto-result="on"
  auto-end="on"
  show-choices="on"
  admin-panel="admins"
  mode="live"
  survey-length="24"
  results-after-vote="on"
  results-at-close="on"
  questions="Is this your first time using the voting system?; Do you prefer mornings or evenings? | Mornings, Evenings; Which season do you like best? | Spring, Summer, Autumn, Winter; How do you usually join worlds? | VR headset, Desktop, Phone; Pick a colour for the next event's theme | Cyan, Violet, Pink, Orange, Gold, Green; Would you come to another event like this?"
  questions-url="">
  <bs-gizmo type="position" attribute="position" />
  <bs-gizmo type="plane" attribute="position" size="1.2 1.2" rotation="90 0 0" />
</bs-snippet>
```

## Settings

| Attribute | Default | Description |
|-----------|---------|-------------|
| `position` | `0 0 3` | World position (`x y z`) of the admin stand. |
| `rotation` | `0 0 0` | World Euler rotation in degrees (`x y z`) of the admin stand. |
| `duration` | `30` | Vote length in seconds. `0` means no limit. Admins can change it in **Settings**. |
| `theme` | `cyan` | Pop-up and panel colour: `cyan`, `blue`, `violet`, `pink`, `orange`, `gold`, `green` or `silver`. |
| `auto-result` | `on` | Show the result bars to everyone by themselves when the timer runs out. |
| `auto-end` | `on` | End the vote as soon as everyone here has voted or skipped. |
| `admin-panel` | `admins` | Who gets the admin panel: `admins` (space admins and people they give access to) or `everyone` (anyone can run votes; space admins can still remove someone's access on the ACCESS page, and it stays off if they rejoin). |
| `show-choices` | `on` | Admins see who voted what on the VOTERS page (off: only who has voted). |
| `mode` | `live` | `live`: one question at a time, everyone together. `survey`: the questions stay open for hours and everyone answers at their own pace. Admins can switch it in **Settings**. |
| `survey-length` | `24` | How long a survey stays open: `1`, `6`, `12` or `24` hours (the room keeps its state for 24 hours at most). |
| `results-after-vote` | `on` | Survey: everyone sees a question's results once they've answered it (off: admins only). |
| `results-at-close` | `on` | Survey: everyone sees the results when the survey closes (off: admins only). |
| `questions` | | Questions to start with (see below). |
| `questions-url` | | A link to a text file, a JSON file, or a Google Sheet published as CSV (question in column A, answers in B to G). |

The three rules are only where a room starts: admins can change them in **Settings**, and the world owner's choice is saved with the world. After the last question, **START NEXT** becomes **RESTART ALL**, which asks before starting again from question 1.

**Survey mode:** admins press **OPEN SURVEY** and a countdown starts on the stand. Everyone sees the stand (questions and info only) and answers at their own pace with **START ALL** or **ANSWER**; anyone can **SKIP**. The questions are locked while it's open. At 0:00:00, or with **CLOSE SURVEY**, the results go to **HISTORY**: export them there, because the room keeps them for 24 hours. Admins can see each person's answers on **VOTERS** (the arrows) and copy them all with **EXPORT ANSWERS**. **RESET TO TAG** in **Settings** goes back to the snippet tag's settings.

### Writing questions

One question per line, or separate them with `;`. Put custom answers after `|`, separated by `,`. A question with no answers is YES / NO.

```
Are you having a good time?;Which map next?|Beach Resort,Haunted Forest,Sky City
```

Use `\;`, `\|` or `\,` for a literal `;`, `|` or `,`. JSON works too: `[{"text":"Which map next?","choices":["Beach","Forest"]}]`. The panel's **EXPORT** button gives you a ready-made code for `questions`.

## Who can run votes

Space admins see the admin panel. They can give admin access to anyone in the room from the **Access** tab; it ends when that person leaves.

Questions and settings edited by the **world owner** are saved with the world for good. Anyone else's edits last 24 hours, like all room state; use **EXPORT** to keep a copy.

## Files

- `easy-voting-system.js`: the snippet page script (votes, admin panel, storage).
- `easy-voting-system-windows.bundle` (PCVR / Desktop) and `easy-voting-system-android.bundle` (Quest / Android): the pop-up and the admin stand.

Snippet created by Vanquish3r with ❤ · [ko-fi.com/vanquish3r](https://ko-fi.com/vanquish3r)
