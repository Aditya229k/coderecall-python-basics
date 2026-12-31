# CodeRecall — Python Basics

**Forgot Python? Recall it in 7 days.**

CodeRecall is an easy, LeetCode-style practice website for programming-language basics. It is built for students and professionals who learned a language once, forgot parts of it, and want their confidence back without watching long tutorials.

No tough DSA. Only basics, practised properly.

## How it works

For every topic, a learner gets:

1. A **5-minute simple doc** — meaning, syntax, examples, common mistakes and a 5-line revision summary
2. **10 practice questions** — predict the output, fix the bug, write small code and one real-life mini task
3. A code editor with **Run** and **Submit**
4. Visible + hidden **test cases**, progressive hints, solution after the first attempt, and an explanation
5. **Confidence score** per topic, saved progress, and revision of weak topics

## Current status

MVP is built and being tested:

- Full 15-topic Python Basics roadmap
- First 5 topics fully playable: Variables/Input/Output, Data Types & Type Conversion, Operators, Conditions, Loops
- 50 practice questions with test cases, hints and solutions
- Python runs safely in the browser with Pyodide in a Web Worker (never on the server)
- Progress, attempts, drafts and per-topic confidence are saved

Topics 6–15 (Strings to OOP Basics) are next. The full approved curriculum is in [docs/curriculum.md](docs/curriculum.md), and the planned production architecture is in [docs/architecture.md](docs/architecture.md).

## Planned production stack

- **Frontend:** Next.js + TypeScript + Tailwind CSS, Monaco Editor
- **Backend:** FastAPI (Python)
- **Database & Auth:** PostgreSQL with Supabase
- **Python execution:** Pyodide in the browser; Judge0 later for other languages
- **Hosting:** Vercel (frontend) + Render (backend)

## Roadmap

- [x] Python Basics curriculum: 15 topics, 150 questions
- [x] MVP: first 5 topics, 50 questions, editor, Run/Submit, test cases, confidence tracking
- [ ] Topics 6–15 playable (100 more questions)
- [ ] Public deployment with custom domain
- [ ] Accounts, streaks and 1/3/7-day spaced revision
- [ ] More languages: JavaScript, Java, C++

## Why this exists

Most platforms teach a language with long tutorials, or test you with hard DSA. There is very little for the person in the middle: *"I know Python, I just forgot it."* CodeRecall is for that person — read for 5 minutes, practise 10 questions, get your confidence back.
