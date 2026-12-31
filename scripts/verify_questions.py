#!/usr/bin/env python3
"""Verify every CodeRecall question.

Loads data/curriculum.json, runs each question's solution against its test
cases with the local Python, checks predict-output answers against the real
snippet output, and prints a pass/fail summary.

Usage:  python3 scripts/verify_questions.py
Exit code 0 = all pass, 1 = something failed.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data" / "curriculum.json"


def normalize(text: str) -> str:
    """Same normalization the web app uses when grading."""
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def run_code(code: str, stdin: str) -> tuple[int, str, str]:
    # Run in a temp folder so file-handling questions do not
    # create .txt/.csv files inside the project.
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.run(
            [sys.executable, "-c", code],
            input=stdin,
            capture_output=True,
            text=True,
            timeout=10,
            cwd=tmp,
        )
    return proc.returncode, proc.stdout, proc.stderr


def main() -> int:
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    total = 0
    passed = 0
    failures = []

    for topic in data["topics"]:
        questions = topic.get("questions", [])
        if not questions:
            continue
        topic_passed = 0
        for q in questions:
            total += 1
            problems = []

            # Structure checks
            for field in ("id", "topic", "title", "type", "statement",
                          "starterCode", "tests", "hints", "solution",
                          "explanation"):
                if not q.get(field):
                    problems.append(f"missing field: {field}")
            if len(q.get("tests", [])) < 2:
                problems.append("needs at least 2 test cases")
            if not (2 <= len(q.get("hints", [])) <= 3):
                problems.append("needs 2-3 hints")

            # Solution must pass every test case
            for i, test in enumerate(q.get("tests", []), 1):
                stdin = test["stdin"]
                if stdin and not stdin.endswith("\n"):
                    stdin += "\n"
                try:
                    code, out, err = run_code(q["solution"], stdin)
                except subprocess.TimeoutExpired:
                    problems.append(f"test {i}: solution timed out")
                    continue
                if code != 0:
                    problems.append(f"test {i}: solution crashed: {err.strip()[-200:]}")
                elif normalize(out) != normalize(test["expectedStdout"]):
                    problems.append(
                        f"test {i}: expected {test['expectedStdout']!r}, got {out!r}")

            # Predict questions: expected answer must match real snippet output
            if q.get("type") == "predict":
                code, out, err = run_code(q["snippet"], "")
                if code != 0:
                    problems.append(f"snippet crashed: {err.strip()[-200:]}")
                elif normalize(out) != normalize(q["expectedAnswer"]):
                    problems.append(
                        f"expectedAnswer {q['expectedAnswer']!r} != snippet output {out!r}")

            if problems:
                failures.append((q["id"], q["title"], problems))
            else:
                passed += 1
                topic_passed += 1
        print(f"{topic['title']}: {topic_passed}/{len(questions)} passed")

    print()
    if failures:
        print(f"FAILED: {passed}/{total} questions passed")
        for qid, title, problems in failures:
            print(f"\n  {qid} — {title}")
            for p in problems:
                print(f"    - {p}")
        return 1
    print(f"ALL PASS: {passed}/{total} questions verified "
          f"(solutions, test cases and predict answers).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
