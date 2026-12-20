# Burrow

A cozy, predictable study desktop for university students. Burrow pulls your courses out of Canvas and your syllabi, then shows every course in the same standard layout, with notes, flashcards and tasks linked to the course and class they belong to.

It's built for students at KTH, but works with any school that uses Canvas. Burrow runs on your own computer, and your data stays there.

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Connect your accounts](#connect-your-accounts)
- [Study tools](#study-tools)
- [Configuration](#configuration)
- [Your data and privacy](#your-data-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Before sharing this with other students](#before-sharing-this-with-other-students)
- [License](#license)

## Features

- **Desktop:** a greeting with what's due, this week at a glance, your courses, flashcards waiting for review and the latest announcements.
- **Courses:** every course has the same tabs: Overview, Schedule, Deadlines, Readings, Files, Grading, Notes, Flashcards and Announcements.
- **Canvas sync:** courses, assignments with due dates, your results and teacher feedback, and announcements. Burrow only reads from Canvas and never changes anything there.
- **Canvas files:** browse a course's files, wherever the teacher keeps them (Files, Modules, Pages or the course overview), and make flashcards from lecture slides without downloading them yourself.
- **TimeEdit sync:** lectures, exercises, labs and exams, with times and rooms, matched to courses by course code.
- **Syllabus reading:** upload a syllabus or kurs-PM (PDF, DOCX, TXT or MD), give a link to it, or paste its text. Burrow fills in the schedule, deadlines, readings and grading.
- **Calendar and tasks:** a month view, plus a task list grouped into Overdue, Today, Tomorrow, Next 7 days and Later. Tasks you added, or that came from a syllabus, can be edited with ✎ and given a time. Ticking a task done or deleting a task or card shows a toast with *Undo*. Canvas assignments are edited in Canvas, since each sync updates them.
- **Notes:** a rich-text editor with math (LaTeX). Turn selected text into a flashcard.
- **Flashcards:** spaced repetition, extra practice before an exam, a "hard ones" round, and cards drafted by Claude from your slides.
- **Exam room:** practise old exams with a timer, mark each question right, partly or wrong, and see which topics you lose points on.
- **Grades:** your weighted average, worked out the way KTH does it.
- **Manage courses:** take a whole old term off your desk at once and restore it any time.

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer and [git](https://git-scm.com).

Get the code:

```bash
git clone git@github.com:sooofiaaa/plannerCanvas.git
```

```bash
cd plannerCanvas
```

Install the dependencies:

```bash
npm install
```

Start Burrow:

```bash
npm run dev
```

Then open http://localhost:5173. Burrow starts with fictional sample courses so you can look around. They're replaced on your first Canvas sync, or you can clear them in Settings. If you've added old exams to a sample course, that course is kept under *Removed courses* on the Manage courses page, so the exams aren't lost.

Keep the terminal open while you use Burrow. Stop it with Ctrl+C.

## Connect your accounts

All three are set up in **Settings** inside the app. Each is optional.

- **Canvas:** in Canvas, go to Account → Settings → New Access Token, then paste the token and your school's Canvas address into Burrow. Some schools turn off student tokens; see [Before sharing this with other students](#before-sharing-this-with-other-students).
- **TimeEdit:** in TimeEdit, open your schedule, choose Subscribe (Prenumerera) and paste the link into Burrow. Classes go to the course with the same course code, and every Sync picks up moved or cancelled classes.
- **Claude (syllabus reading, flashcards and old exams):** paste a key from [platform.claude.com](https://platform.claude.com). Without one, syllabus reading falls back to a basic pattern scan, and flashcards from a file aren't available. Using Claude is billed to your API account.

Press **Sync** in the taskbar to fetch the latest from Canvas and TimeEdit.

## Study tools

**Flashcards from a file:** on the Flashcards page or a course's Flashcards tab, choose *Make cards from a file* and upload lecture slides or notes (PDF, DOCX, TXT or MD, up to 20 MB). Claude drafts the cards, with math where it fits, and gives each a topic, reusing the topics from the course's old exams and cards. You tick, edit or drop each one before it's added, and closing the window asks before throwing the drafts away. For a course from Canvas, *Choose from Canvas* picks the slides from the course's files instead. Needs a Claude API key. PowerPoint files need to be saved as PDF first.

To keep the cost down, Burrow sends only the text of a PDF when the slides are mostly text, and uses a cheaper model with short thinking for cards. Slides that are mostly pictures or scans are sent as pages, so Claude can see them. For formulas, diagrams or handwriting that don't come through as text, tick *Let Claude see the slides as pictures*; it costs a lot more.

**Flashcards from Canvas:** a course's Files tab lists its PDFs and Word files from Canvas, from the course's Files, its Modules, and links on its overview (front page), syllabus and other pages, since many teachers turn Files off and put slides there instead. Burrow remembers each course's list while it runs, so opening a course again is instant; a list older than ten minutes is shown right away and checked against Canvas in the background, and *Refresh* asks Canvas straight away. Pick *Newest first* or *By section* to see them grouped the way the course is laid out: a page in a module is shown as a smaller heading inside that module, and other pages get their own heading. In *Newest first*, each file says where it's linked, like "Vecka 2 › Övningar". Sections and pages fold open and shut and show how many files they hold. With more than three, they start shut; *Open all* opens every one, and Burrow remembers which you left open in each course. When a course hides its list of pages, Burrow reads the pages its modules link to, up to 40. *Make cards* downloads the file and drafts cards from it the same way. If a course has neither, download the file from Canvas and use *Make cards from a file*. PowerPoint files need to be saved as PDF first.

**Results and feedback:** each Canvas sync fetches your scores, grades and teacher comments once they're published. They appear on the course's Grading tab under *Your results*, and as a green chip in the task list. After a sync, Burrow tells you how many new results arrived.

**Practising:** *Practise* reviews the cards that are due, most overdue first, then takes on up to 20 cards you've never practised, and schedules each one's next review. If more new cards are waiting, *Learn N more new cards* at the end carries on with them, and otherwise they wait for your next session. *Practise anyway* and *Hard ones* let you study ahead without changing that schedule. Flip a card with the space bar and grade it with keys 1 to 4: *Again* brings it back today, *Hard* tomorrow, *Okay* in 2 days, and *Easy* pushes it further out each time (3 days, then 8, then growing). U (or *Undo last grade*) takes back a grade you gave by mistake. Under the card, *Your notes* is a box for your guess or a note to yourself, with the ∑ button for formulas. Nothing in it is sent anywhere or graded, and it's cleared when you leave the practice page. While you're typing there, Ctrl or Cmd + Enter flips the card. In *All cards*, the course buttons choose which courses' cards are listed, and you can search, sort (due soonest, newest or hardest first) and filter by topic.

**Topics:** every card can have a topic, like *Eigenvalues*; click a card's topic to change it. A course's Flashcards tab lists its topics under *Practise a topic*, and a topic practice round leaves your review schedule alone, like *Practise anyway*. Topics are shared with the exam room: in *Where you lose points*, each topic has *Practise N cards* when the course has cards on it, or *Make cards*, which opens *Make cards from a file* focused on that topic.

**Math:** write `$$x^2$$` for a formula inside a sentence and `$$$\int_0^1 x\,dx$$$` for a formula on its own line, in flashcards and notes alike.

**Exam room:** add old exams under *Exam room* (PDF, DOCX, TXT or MD), along with the answer sheet if you have one. With a Claude API key, Claude lists the questions, their points, the course topic each one tests and each answer from the answer sheet, reusing the topic names from the course's earlier exams. Without a key you type them in, and you can also add an exam with no file. For a course from Canvas, *Choose from Canvas* picks the exam or answer sheet from the course's files instead of uploading it, wherever the course keeps them; files whose names look like exams or solutions are listed first. An answer sheet can be added later from the exam's page too, uploaded or from Canvas. Questions and answers can contain math, written the same way as in flashcards.

Then press *Practise*: pick the exam's own writing time, your own countdown or no limit. The exam stays on the left and the questions on the right, each scrolling on its own, and you can switch to the answer sheet when you check your work. The timer keeps running if you leave the page, like a real exam, and can be paused. Mark each question ✓ right, ~ partly or ✗ wrong (*Show answer* reveals its answer), then *Finish* for your score (weighted by points when the exam has them). *Where you lose points* groups every marked question by topic, hardest first, and notes when a topic is getting better or slipping. *Clear history* there deletes your finished runs, for all courses or the one picked in the course list, while keeping the exams themselves. A course's Overview links to its exams.

**Grades:** pick a final grade and credits for finished courses on the Grades page (or a course's Overview). Burrow works out the weighted average KTH uses for exchange applications: total (grade × credits) ÷ total credits, with A = 5, B = 4.5, C = 4, D = 3.5, E = 3 and F or not completed = 0. Pass/fail and ungraded courses are left out, and × hides a course you don't want listed or counted. You can also add past courses that were never in Burrow. The result is an estimate; your international coordinator calculates the official one.

## Configuration

Burrow works without any settings. These environment variables change its defaults:

| Variable | Default | What it does |
| --- | --- | --- |
| `BURROW_WEB_PORT` | `5173` | Port of the page in `npm run dev`. |
| `BURROW_API_PORT` | `8787` | Port of the local API server. In `npm run dev` the page follows it. |
| `BURROW_DATA_DIR` | `.data` | Folder where your workspace and tokens are saved. |
| `BURROW_MODEL` | `claude-opus-5-5` | Claude model used for syllabi and old exams. |
| `BURROW_CARDS_MODEL` | `claude-sonnet-5-5` | Claude model used for flashcards, a cheaper one since writing cards is a simpler job. |
| `ANTHROPIC_API_KEY` | none | Claude API key to use when none is saved in Settings. |

For example:

```bash
BURROW_WEB_PORT=5180 BURROW_API_PORT=8790 npm run dev
```

Then open http://localhost:5180. Use `localhost` or `127.0.0.1`: the server refuses other addresses.

## Your data and privacy

- Everything is saved in the `.data` folder in the project: `workspace.json` holds your courses, notes, tasks, flashcards and exam results, `secrets.json` holds your Canvas token, TimeEdit link and Claude key, and `exams/` holds the old exams and answer sheets you've added. When the server starts, it deletes exam files that no exam uses anymore and that are more than a day old. Only your user account can read them.
- git ignores `.data`, so it is never committed or pushed.
- **Back up:** Settings → *Download backup* saves your workspace as a JSON file. It doesn't include your tokens, keys or exam files. To keep everything, copy the whole `.data` folder.
- **Moving the project:** `.data` is a hidden folder, so Finder doesn't show it. Move it along with the rest of the project, or press Cmd+Shift+. in Finder to show hidden files.
- The server only accepts requests from Burrow's own page on this computer.
- Your Canvas results and teacher comments are saved in `workspace.json` like the rest of your study data. Canvas files are never saved, and the lists of a course's files are only kept in the server's memory until it stops; Burrow downloads one only when you make cards from it, and your Canvas token is only sent to your Canvas address, not to the file storage Canvas redirects downloads to.
- When a Claude key is set, the files you ask Burrow to read are sent to Anthropic's API. Nothing else leaves your computer, apart from the requests to Canvas and TimeEdit.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "Couldn't reach the Burrow server. Is it running?" | Start it with `npm run dev`, and check the terminal for errors. Make sure you're on http://localhost:5173. |
| The taskbar says "Not saved!" with a Reload button | Burrow is open in another tab that saved newer work. Reload this tab. |
| The taskbar says "Not saved!" with Try again | The server stopped. Start it again, then press Try again. |
| Canvas rejects the token | Tokens can expire or be removed. Make a new one in Canvas and connect again. |
| "Canvas won't list the files in this course, and none are linked in its modules, pages, overview or syllabus" | The teacher has turned off Files and links no files elsewhere, or keeps them on another site. Download the file from Canvas instead and use *Make cards from a file*. |
| TimeEdit classes don't show up | The course in Burrow needs the same course code as in TimeEdit, such as SF1624. |
| `EADDRINUSE` for port 8787, or the page opens on 5174 | Burrow is already running in another terminal. Stop that one first, or use the one that's running. |
| Sample courses came back | `.data` is missing. Restore it from your backup or from where the project was before. |

## Development

| Part | Where |
| --- | --- |
| Screens | `src/views` |
| Retro windows, buttons, pixel art | `src/ui`, `src/styles.css` |
| App state, autosave, routing | `src/store.ts` |
| Data model, Canvas, TimeEdit and syllabus merging, flashcard scheduling, grades | `shared` |
| API server: Canvas client, TimeEdit, syllabus and flashcard reading, storage | `server` |

Built with React, TypeScript and Vite on the front end, and a small [Hono](https://hono.dev) server on Node. The local server exists because browsers can't call Canvas directly and API keys shouldn't live in a web page. In development, Vite serves the page on port 5173 and forwards `/api` to the server on 8787.

Run the tests:

```bash
npm test
```

Check the types:

```bash
npm run typecheck
```

To run a production build at http://127.0.0.1:8787:

```bash
npm run build && npm start
```

Before committing, run both the tests and the type check.

## Before sharing this with other students

Burrow is currently a single-person app that runs on your own computer. A hosted version would need:

- User accounts and a real database in place of the `.data` folder.
- Canvas OAuth in place of pasted tokens. This requires a developer key issued by each school's Canvas admin.
- Encrypted token storage, and a plan for who pays for syllabus reading.

## License

Burrow is released under the [MIT License](LICENSE). You may use, change and share the code, as long as the copyright notice and license text come along with it.
