# Repo Compass v2 — User testing protocol

Part of issue #10. About 5–10 minutes per person. Run it with at least two people who haven't used Repo Compass v2 before. One test should be on a phone if possible, and one on a laptop.

## Setup

- **Site:** https://repo-compass-b65e.vercel.app
- **Repository for every task:** `vercel/swr` (paste `https://github.com/vercel/swr` or tap the `vercel/swr` example).
- Write down the device, browser and screen size (phone or laptop).
- **Facilitator:** read the tasks aloud or hand them over on paper. Don't explain the interface or say where things are. If someone is stuck for about a minute, note it and move on to the next task.
- Ask them to think aloud: "Say what you're looking for and what you expect to happen."

## Script (read to the participant)

> "This is a tool for getting oriented in an unfamiliar code repository. I'm testing the tool, not you, so there are no wrong answers. Please think aloud as you go. I won't help during the tasks, but I'll answer questions at the end."

## Tasks

1. **Starting point.** Open `vercel/swr`. Find a good file to start reading, and tell me why you picked it.
2. **Find and read a file.** Find the file named `cache.ts` and read its contents without leaving the site.
3. **Connections.** Find the file `src/_internal/types.ts`. How many files use it (import it), and what are some of them?
4. **Graph and page.** Scroll down the page past the dependency graph. Then zoom in on the graph.
5. **A non-code file.** Select `README.md`. What does the app tell you about it, and what would you do next?

### What to watch for (facilitator only)

| Task | Completed if… | Watch for |
|---|---|---|
| 1 | They use "Where to start" (or a README/entry file) and give a reason. | Do they notice "Where to start" at all? On a phone, how far do they scroll to find it? |
| 2 | They use search and open "Preview file". | Do they find search? Do they look for "Preview" or leave for GitHub? |
| 3 | They say "15" (Imported by) and name one or two files. | Do they read the graph or the side panel? Is the "?" explanation used? |
| 4 | The page scrolls normally over the graph, and the graph zooms (Ctrl/⌘ + scroll, the + button, or a pinch on a phone). | Does an ordinary scroll get "trapped" by the graph? Do they find a way to zoom? |
| 5 | They read the "Documentation file" message and pick a next step (preview, a suggested file, or GitHub). | Is the message clear, or does it read as an error? |

## After the tasks (1–2 minutes)

1. What was the most confusing moment?
2. What was most useful?
3. On a scale of 1–5, how confident would you feel starting to read this repository now?

## Results (fill in after each session; record only what was actually observed or said)

### Participant A
- Date / device / browser / screen:
- Task 1 — completed? time? notes:
- Task 2 — completed? time? notes:
- Task 3 — completed? time? notes:
- Task 4 — completed? time? notes:
- Task 5 — completed? time? notes:
- Answers to the follow-up questions (quote exactly):

### Participant B
- Date / device / browser / screen:
- Task 1 — completed? time? notes:
- Task 2 — completed? time? notes:
- Task 3 — completed? time? notes:
- Task 4 — completed? time? notes:
- Task 5 — completed? time? notes:
- Answers to the follow-up questions (quote exactly):

### Findings and decisions
| # | Finding (who, which task) | Severity | Decision (fix now / defer / no change) |
|---|---|---|---|
| | | | |
