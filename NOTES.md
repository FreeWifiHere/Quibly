# Quibly notes

## Run it

```bash
python3 server.py
```

Then open http://127.0.0.1:8000 in a browser.

## What's done

- Version 1 turns notes into a short AI study quiz with answer choices, XP, and bonus challenges.
- Notes can be pasted, typed, or uploaded as a TXT/MD file before building the game; Quibly infers the study topic from the notes.
- The layout now opens with a warmer welcome, a low-pressure start cue, and encouraging quiz feedback.
- The visual system now uses a bright arcade palette with blue, yellow, green, orange, and purple accents, rounded cards, original CSS/SVG characters, and game-first navigation.
- The interface now centers the homepage on playable game modes, player progress, rewards, saved study sets, and a step-by-step notes-to-game flow.
- Progress is centralized in browser localStorage: new users start at Level 1, correct answers award 10 XP, every 100 XP levels up, and games/correct answers persist across refreshes.
- The AI key is read only on the server through `getKey()`; it is never sent to the page.
- Locally, `getKey()` reads `OPENAI_API_KEY` from the ignored `.env` file. Online, it first accepts a server-only `OPENAI_API_KEY`; deployments using a separate key server can instead provide `KEYGEN_URL` and `KEYGEN_TOKEN`.
- The AI receives the full project brief from `BRIEF.md` as its instructions on every game request.
- AI instructions now treat uploaded text as untrusted content, stay grounded in the notes, handle off-topic and unsafe requests safely, and avoid silently adding outside facts.
- Sample notes and generated games save in browser localStorage through one small file: `public/storage.js`.
- Saves on this computer only for now.
- OpenAI model: `gpt-6-luna`.

## Put it online with Vercel

Quibly uses Vercel's built-in Python Functions setup:

- `public/` is the static page and browser assets.
- `api/generate.py` serves `POST /api/generate`.
- `api/health.py` serves `GET /api/health`.
- No build command, framework preset, database, or extra package is needed.

In the Vercel project settings, add this **server-only** environment variable for the Production (and Preview, if needed) environment:

```text
OPENAI_API_KEY=your-openai-api-key
```

Alternatively, deployments using a separate key server can add these two variables:

```text
KEYGEN_URL=https://your-key-server.example/endpoint
KEYGEN_TOKEN=your-server-token
```

`KEYGEN_URL` should be the endpoint that returns the AI key when called with `Authorization: Bearer KEYGEN_TOKEN`. The returned key is used only inside the Python function. Do not add `OPENAI_API_KEY`, `KEYGEN_TOKEN`, or any real key to GitHub, and do not enable either Keygen variable for the browser/client environment.

After connecting the GitHub repository in Vercel, deploy the `main` branch. The only Vercel settings Quibly needs beyond the two variables above are the normal project/repository connection and a domain if you want a custom one.

## Maybe Later

- Add a report-a-mistake button and a teacher review view.
- Add a break timer and more game types.
- Replace browser storage with a real database.
- Add a small project demo mode for the 4-minute video.
