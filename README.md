# FirstStepStudy — Flashcards Platform

A full-stack flashcard study platform built for individual learners and classrooms. Combines spaced repetition, AI-assisted grading, PDF import, and classroom management into a single cohesive learning tool.

**Live:** [firststepstudy.com](https://firststepstudy.com) &nbsp;|&nbsp; **Backend:** Vercel Functions

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Features](#features)
  - [Spaced Repetition System](#1-spaced-repetition-system)
  - [AI Grading](#2-ai-grading)
  - [PDF to Flashcards](#3-pdf-to-flashcards)
  - [Analytics](#4-analytics)
  - [Classroom System](#5-classroom-system)
  - [Performance & Cost Optimizations](#6-performance--cost-optimizations)
- [Architecture](#architecture)
- [Security](#security)
- [Running Locally](#running-locally)
- [Challenges & Learnings](#challenges--learnings)
- [Future Work](#future-work)

---

## Overview

FirstStepStudy is designed around the insight that most flashcard apps treat all cards the same. This platform uses a **staged recall model** — cards progress through Learn → Recall → Memorized stages based on user performance, and never clutter the session with cards the student already knows.

It also extends flashcard studying to classrooms: teachers can create classes, share decks, and track per-student progress. AI grading handles open-ended answers without requiring exact phrasing.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla JavaScript (ES Modules), HTML, CSS |
| Backend | Node.js (AI proxy server) |
| Database | Supabase (PostgreSQL) |
| Auth | Supabase Auth (email/password + Google OAuth) |
| AI | Anthropic Claude API |
| Frontend Deploy | Vercel |
| Backend Deploy | Vercel Functions |

No bundler. No frontend framework. The entire client is plain ES modules served statically — keeping the stack minimal and load times fast.

---

## Features

### 1. Spaced Repetition System

Cards move through three explicit stages:

- **Learn** — new or failed cards, reviewed every session
- **Recall** — cards the user got right once; reviewed less frequently
- **Memorized** — cards consistently answered correctly; excluded from normal rotation

This eliminates the common problem of over-reviewing known material. Sessions focus attention where it's actually needed.

**Large Deck Mode:** For decks with many cards, the system maintains a rotating active subset rather than flooding the session. A backlog queue cycles unseen cards into the active set as cards are mastered, ensuring full coverage over time without session overload.

---

### 2. AI Grading

Open-ended flashcard answers are graded by Claude via a secure proxy server. The grading system distinguishes between two modes:

- **Exact match** — used for cards where precise wording matters (dates, definitions, formulas)
- **Concept match** — used for open-ended answers; the AI evaluates whether the core idea is correct regardless of phrasing

The browser sends a Supabase session token to the same-origin Vercel Function. The function verifies the user and checks the confirmed email against the server allowlist. A failed request or invalid grade leaves progress unchanged.

---

### 3. PDF to Flashcards

Users can upload a PDF and automatically generate a flashcard deck from it.

**Pipeline:**
1. PDF is parsed client-side using a JavaScript PDF library — no file upload to a server
2. Raw extracted text is cleaned with heuristics: page numbers, running headers, short orphaned lines, and repeated footers are stripped
3. Cleaned text (up to 40,000 characters) is sent to the AI proxy, which returns structured flashcard pairs
4. Cards are inserted directly into the user's deck

Keeping PDF parsing client-side avoids upload latency, eliminates a storage concern, and keeps the backend stateless.

---

### 4. Analytics

Every study session is tracked with card-level granularity.

**What's recorded per session:**
- Session start/end timestamps and duration
- Total answers submitted, correct, and incorrect
- Stage distribution (how many cards were in Learn / Recall / Memorized)
- Per-card accuracy history

**Aggregate tracking:** A separate `analytics_aggregates` table maintains running totals per user per deck, avoiding expensive full-table scans for dashboard queries.

**Classroom analytics:** Teachers see per-student breakdowns across shared decks — which students are actively studying, accuracy rates, and last-studied timestamps.

---

### 5. Classroom System

**Teacher flow:**
- Create a class with an optional allowed-domain restriction (e.g., restrict enrollment to `@school.edu` addresses)
- Invite students by email
- Share decks with a class — a snapshot of the deck is stored at share time, so teacher edits don't disrupt students mid-study
- Award badges to students for milestones or achievements

**Student flow:**
- Students see shared decks in their dashboard automatically after enrollment
- Progress on shared decks is tracked independently per student in `shared_deck_progress`
- Badges are visible on the student's profile

**Badge system:** Teachers can assign up to two badges per student per class. Badges are stored on the class record and rendered in the student view.

---

### 6. Performance & Cost Optimizations

Haiku 5.5 runs at low effort with thinking disabled. Grades have a 64-token output ceiling. The notes prompt requests up to 3–30 cards depending on text length, with a 232–1,744 token output ceiling. Notes are limited to 40,000 characters. Only extracted text is sent. No prompts or answers are logged by the application.

For an opt-in paid integration test run `node server/smokeAI.js` with the server key. The test uses synthetic examples and no Supabase accounts. A production build runs this only when AI_SMOKE_COMMIT matches its full Git SHA. Disable that setting after the test to avoid repeat calls on redeployment.

AI API calls are the primary cost driver. Several optimizations keep usage in check:

- **Response caching:** Grading results for identical (card, answer) pairs are cached client-side. Re-submissions don't hit the API.
- **Input normalization:** Whitespace is collapsed before cache lookup, improving hit rates without compromising correctness.
- **Eliminated retry loops:** Early versions retried failed AI calls automatically, which multiplied costs during outages. Failures now surface immediately to the user rather than retrying silently.
- **Exact-match short-circuit:** If the user's answer matches the expected answer exactly (post-normalization), the AI is never called. Grading is instant and free.

---

## Architecture

The original static frontend uses Supabase Auth and Postgres. Vercel serves the frontend, /api/grade and /api/generate-deck. PDF text extraction runs in the browser.

## Security

The desktop beta gate is a welcome screen. It provides no security. Keep privileged credentials out of the frontend. AI access requires a confirmed Supabase email matching an address or exact domain in AI_ALLOWED_EMAILS. Per-instance limits reduce bursts but cannot guarantee a global spending cap.

## Running Locally

Use Node 22 or 24. Run `npm test` for offline tests with fake API responses. Use `vercel dev` to run the website and functions together. The included public Supabase settings point at the original project. Use a test project in src/config.js before testing writes against test data. This package does not include a database backup or schema.

Set ANTHROPIC_API_KEY and AI_ALLOWED_EMAILS (comma-separated addresses and exact domains, e.g. `@family.example,guest@example.org`. Subdomains require their own entry) in the server environment for AI features. ANTHROPIC_MODEL is optional. Do not commit secrets. With a key available in the shell, `npm run check:ai` requests only model metadata. It does not check credit balance or send a message. Vercel runs the tests and copies the static site to dist. Production builds also require the allowlist and a successful model metadata lookup. Preview builds skip the live lookup.

## Challenges & Learnings

**Cost control without degrading UX**
Open-ended grading via API is expensive at scale. The solution wasn't to remove AI grading but to be precise about when it runs: exact-match short-circuiting, client-side caching, and eliminating silent retries collectively cut API calls significantly without touching the user-facing experience.

**Async state consistency with Supabase**
Migrating from synchronous localStorage to async Supabase calls exposed several places where state was read immediately after a write, before the async operation completed. Auditing every write path to ensure callers properly `await` results — and where necessary, refetching state rather than optimistically mutating it — was the most tedious part of the migration and the most important for correctness.

**Designing for learning, not just UI**
The hardest product decision was the staged recall system. A simpler implementation would randomize all cards equally. The staged system requires tracking more state and makes the session logic more complex — but it's the difference between an app that feels right and one that doesn't. Getting the UX to feel natural (not mechanical) while enforcing the learning model required more iteration than any technical problem.

---

## Future Work

- **At-risk student detection** — surface students who haven't studied in N days or whose accuracy is declining, with teacher alerts
- **Study reminders** — scheduled push/email reminders tied to each user's study cadence
- **Improved analytics dashboards** — visual charts for accuracy over time, stage progression curves, and deck completion rates
- **Collaborative deck creation** — allow multiple teachers to co-edit a shared deck
- **Adaptive difficulty** — weight card selection by historical accuracy per card, not just current stage

