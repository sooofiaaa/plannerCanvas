# Burrow

A cozy, predictable study desktop for university students. Burrow pulls your courses out of Canvas and your syllabi, then shows every course in the same standard layout, with notes, flashcards and tasks linked to the course and class they belong to.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. Burrow starts with fictional sample courses so you can look around.

## Connect your accounts

Both are set up in **Settings** inside the app.

- **Canvas:** in Canvas, go to Account → Settings → New Access Token, then paste the token and your school's Canvas address into Burrow. Some schools turn off student tokens; see "Before sharing this with other students".
- **TimeEdit:** in TimeEdit, open your schedule, choose Subscribe (Prenumerera) and paste the link into Burrow. Classes go to the course with the same course code, and every Sync picks up moved or cancelled classes.
- **Claude (syllabus reading):** paste a key from [platform.claude.com](https://platform.claude.com). Without one, Burrow falls back to a basic pattern scan. Documents you upload are sent to Anthropic's API when a key is set.

Tokens and study data stay in the `.data` folder on your computer, which git ignores.

## Study tools

**Flashcards from a file:** on the Flashcards page or a course's Flashcards tab, choose *Make cards from a file* and upload lecture slides or notes (PDF, DOCX, TXT or MD). Claude drafts the cards, with math where it fits, and you tick, edit or drop each one before it's added. Needs a Claude API key.

**Grades:** pick a final grade and credits for finished courses on the Grades page (or a course's Overview). Burrow works out the weighted average KTH uses for exchange applications: total (grade × credits) ÷ total credits, with A = 5, B = 4.5, C = 4, D = 3.5, E = 3 and F or not completed = 0. Pass/fail and ungraded courses are left out, and × hides a course you don't want listed or counted.

## What's inside

| Part | Where |
| --- | --- |
| Screens | `src/views` |
| Retro windows, buttons, pixel art | `src/ui`, `src/styles.css` |
| Data model, Canvas and syllabus merging, flashcard scheduling | `shared` |
| Canvas client, syllabus reading, storage | `server` |

The local server exists because browsers can't call Canvas directly and API keys shouldn't live in a web page.

To use a different Claude model, set `BURROW_MODEL`. The API server's port is `BURROW_API_PORT` (default 8787).

## Commands

```bash
npm test
```

```bash
npm run typecheck
```

To run a production build at http://127.0.0.1:8787:

```bash
npm run build && npm start
```

## Before sharing this with other students

Burrow is currently a single-person app that runs on your own computer. A hosted version would need:

- User accounts and a real database in place of the `.data` folder.
- Canvas OAuth in place of pasted tokens. This requires a developer key issued by each school's Canvas admin.
- Encrypted token storage, and a plan for who pays for syllabus reading.
