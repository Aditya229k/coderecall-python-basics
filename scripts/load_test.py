#!/usr/bin/env python3
"""Load test for the CodeRecall static site (stdlib only).

Usage:
    python -m http.server 8000          # terminal 1
    python scripts/load_test.py         # terminal 2

Options:
    --url http://localhost:8000   Base URL (default http://localhost:8000)
    --levels 50,100,200           Concurrent-user levels to test
    --requests-per-user 4         Requests each simulated user makes
                                   (one per page asset, cycling the list)

Each simulated user downloads the same assets a browser needs for the
home page: index.html, styles.css, app.js and data/curriculum.json.
Note: the Python compiler (Pyodide) runs in each user's own browser,
so this test measures static-file serving only -- there is no server
compile load to test. Against a production CDN (Vercel/Cloudflare)
point --url at the deployed site to measure the CDN/load balancer.
"""

import argparse
import statistics
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ASSETS = ["/", "/styles.css", "/app.js", "/data/curriculum.json"]


def fetch(base_url, path):
    """One GET request. Returns (ok, seconds, bytes, error)."""
    start = time.perf_counter()
    try:
        req = urllib.request.Request(base_url + path, headers={"User-Agent": "coderecall-load-test"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read()
            return resp.status == 200, time.perf_counter() - start, len(body), ""
    except Exception as exc:  # HTTPError, URLError, timeout, ...
        return False, time.perf_counter() - start, 0, f"{type(exc).__name__}: {exc}"


def percentile(sorted_values, pct):
    if not sorted_values:
        return 0.0
    index = min(len(sorted_values) - 1, int(round(pct / 100 * len(sorted_values))) - 1)
    return sorted_values[max(0, index)]


def run_level(base_url, users, requests_per_user):
    jobs = []
    for user in range(users):
        for i in range(requests_per_user):
            jobs.append(ASSETS[(user + i) % len(ASSETS)])
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=users) as pool:
        results = list(pool.map(lambda p: fetch(base_url, p), jobs))
    wall = time.perf_counter() - start

    latencies = sorted(r[1] for r in results)
    ok = sum(1 for r in results if r[0])
    errors = [r[3] for r in results if not r[0]]
    total_bytes = sum(r[2] for r in results)
    print(f"\n{users} concurrent users x {requests_per_user} requests = {len(jobs)} requests")
    print(f"  success: {ok}/{len(jobs)} ({ok / len(jobs) * 100:.1f}%)  errors: {len(errors)}")
    print(f"  wall time: {wall:.2f}s  throughput: {len(jobs) / wall:.0f} req/s  "
          f"data: {total_bytes / 1024 / 1024:.1f} MB")
    print(f"  latency avg {statistics.mean(latencies) * 1000:.0f} ms | "
          f"p50 {percentile(latencies, 50) * 1000:.0f} ms | "
          f"p95 {percentile(latencies, 95) * 1000:.0f} ms | "
          f"p99 {percentile(latencies, 99) * 1000:.0f} ms | "
          f"max {latencies[-1] * 1000:.0f} ms")
    for err in sorted(set(errors))[:5]:
        print(f"  error sample: {err}")
    return ok == len(jobs)


def main():
    parser = argparse.ArgumentParser(description="CodeRecall static-site load test")
    parser.add_argument("--url", default="http://localhost:8000")
    parser.add_argument("--levels", default="50,100,200")
    parser.add_argument("--requests-per-user", type=int, default=4)
    args = parser.parse_args()
    base_url = args.url.rstrip("/")

    ok, _, size, err = fetch(base_url, "/")
    if not ok:
        print(f"Cannot reach {base_url}/ ({err}).")
        print("Start the site first:  python -m http.server 8000")
        return 1
    print(f"Target: {base_url}  (index {size} bytes, assets: {', '.join(ASSETS)})")

    all_ok = True
    for level in args.levels.split(","):
        all_ok = run_level(base_url, int(level), args.requests_per_user) and all_ok
    print("\nRESULT:", "ALL LEVELS PASSED (100% success)" if all_ok else "SOME REQUESTS FAILED")
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
