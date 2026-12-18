#!/usr/bin/env python3
"""Builds scripts/problems/original-problems.json, our original problem bank.

Every problem here is written by us (source 'custom', original true). Each has a
reference solution in Python; this script RUNS that solution on every test input
and stores its output as the expected output, so no expected output is typed by hand.
The first two tests of each problem are visible examples; the rest are hidden.

    python3 scripts/problems/build_original.py      # rewrite the JSON
    pnpm db:seed-problems                            # load it (see scripts/seed-problems.ts)

Never paste LeetCode or Codeforces statements or tests here (problem-bank rule).
"""

import json
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "original-problems.json")
rng = random.Random(20261218)  # fixed seed: the JSON only changes when this file does


def ints(xs):
    return " ".join(map(str, xs))


PROBLEMS = []


def problem(slug, title, difficulty, tags, roles, description, solution, inputs):
    PROBLEMS.append(
        dict(
            slug=slug,
            title=title,
            difficulty=difficulty,
            tags=tags,
            roles=roles,
            description=description.strip(),
            solution=solution.strip() + "\n",
            inputs=inputs,
        )
    )


# ---------------------------------------------------------------- easy

big = [rng.randint(-10**9, 10**9) for _ in range(30000)]
problem(
    "sum-of-an-array", "Sum of an Array", "easy", ["arrays", "math"], ["swe", "backend", "frontend"],
    "The first line holds n (1 ≤ n ≤ 10^5). The second line holds n integers, each between -10^9 and 10^9. Print their sum.",
    """
import sys
d = sys.stdin.read().split()
n = int(d[0])
print(sum(map(int, d[1:1 + n])))
""",
    ["3\n1 2 3\n", "1\n-5\n", "4\n1000000000 1000000000 1000000000 1000000000\n",
     "5\n-1 -2 -3 4 2\n", f"{len(big)}\n{ints(big)}\n"],
)

problem(
    "reverse-the-words", "Reverse the Words", "easy", ["strings"], ["swe", "frontend"],
    "One line of words separated by single spaces. Print the words in reverse order, separated by single spaces.",
    """
print(" ".join(input().split()[::-1]))
""",
    ["hello world\n", "one\n", "a b c d\n", "the quick brown fox jumps\n"],
)

problem(
    "count-the-vowels", "Count the Vowels", "easy", ["strings"], ["swe", "frontend", "backend"],
    """
One line of text (1 to 10^5 characters) made of lowercase and uppercase English letters and spaces.
Print how many of its characters are vowels (a, e, i, o, u, in either case).
""",
    """
s = input()
print(sum(1 for c in s.lower() if c in "aeiou"))
""",
    ["Hello World\n", "rhythm\n", "AEIOU aeiou\n", "Programming Is Fun\n",
     " ".join("".join(rng.choice("abcdefghijklmnopqrstuvwxyzAEIOU") for _ in range(8)) for _ in range(3000)) + "\n"],
)

problem(
    "second-largest-value", "Second Largest Value", "easy", ["arrays"], ["swe", "backend"],
    """
The first line holds n (1 ≤ n ≤ 10^5). The second line holds n integers between -10^9 and 10^9.
Print the second largest DISTINCT value. If all values are equal, print NONE.
""",
    """
import sys
d = sys.stdin.read().split()
n = int(d[0])
vals = sorted(set(map(int, d[1:1 + n])), reverse=True)
print(vals[1] if len(vals) > 1 else "NONE")
""",
    ["5\n3 9 2 9 7\n", "3\n4 4 4\n", "1\n10\n", "4\n-1 -5 -3 -1\n", "2\n1000000000 -1000000000\n"],
)

problem(
    "running-total", "Running Total", "easy", ["arrays", "prefix-sums"], ["swe", "backend", "frontend"],
    """
The first line holds n (1 ≤ n ≤ 10^5). The second line holds n integers between -10^9 and 10^9.
Print n numbers on one line, separated by spaces: the i-th number is the sum of the first i values.
""",
    """
import sys
d = sys.stdin.read().split()
n = int(d[0])
out, total = [], 0
for x in d[1:1 + n]:
    total += int(x)
    out.append(total)
print(" ".join(map(str, out)))
""",
    ["4\n1 2 3 4\n", "3\n5 -5 5\n", "1\n7\n", "5\n1000000000 1000000000 1000000000 -1 0\n"],
)

problem(
    "palindrome-sentence", "Palindrome Sentence", "easy", ["strings", "two-pointers"], ["swe", "frontend"],
    """
One line of text (1 to 10^5 characters). Ignore every character that is not an English letter or a digit,
and ignore letter case. Print YES if what is left reads the same forwards and backwards, otherwise NO.
An empty remainder counts as YES.
""",
    """
s = [c.lower() for c in input() if c.isascii() and c.isalnum()]
print("YES" if s == s[::-1] else "NO")
""",
    ["Never odd, or even.\n", "Hello there\n", "12321\n", "ab\n", "!!!\n", "Step on no pets\n"],
)

# -------------------------------------------------------------- medium

problem(
    "balanced-brackets", "Balanced Brackets", "medium", ["stacks", "strings"], ["swe", "backend"],
    "One line containing only the characters ()[]{} (length 1 to 10^5). Print YES if every bracket is closed in the right order, otherwise NO.",
    """
s = input().strip()
pairs = {")": "(", "]": "[", "}": "{"}
st = []
ok = True
for c in s:
    if c in "([{":
        st.append(c)
    elif not st or st.pop() != pairs[c]:
        ok = False
        break
print("YES" if ok and not st else "NO")
""",
    ["([]{})\n", "([)]\n", "((\n", "{[()()]}\n", "]\n", "(" * 30000 + ")" * 30000 + "\n"],
)


def pair_input(n, lo, hi):
    while True:
        a = [rng.randint(lo, hi) for _ in range(n)]
        i, j = sorted(rng.sample(range(n), 2))
        t = a[i] + a[j]
        sums = {}
        count = 0
        seen = {}
        for k, x in enumerate(a):
            count += seen.get(t - x, 0)
            seen[x] = seen.get(x, 0) + 1
        if count == 1:
            return f"{n} {t}\n{ints(a)}\n"


problem(
    "pair-with-target-sum", "Pair With Target Sum", "medium", ["arrays", "hashing"], ["swe", "backend"],
    """
The first line holds n and t (2 ≤ n ≤ 10^5, |t| ≤ 2·10^9). The second line holds n integers between -10^9 and 10^9.
Exactly one pair of positions i < j has values that add up to t. Print i and j (1-based), separated by a space.
""",
    """
import sys
d = sys.stdin.read().split()
n, t = int(d[0]), int(d[1])
where = {}
for j in range(n):
    x = int(d[2 + j])
    if t - x in where:
        print(where[t - x] + 1, j + 1)
        break
    where.setdefault(x, j)
""",
    ["4 9\n2 7 11 15\n", "3 6\n3 2 4\n", "2 -3\n-1 -2\n", pair_input(200, -50, 10**6), pair_input(30000, -10**9, 10**9)],
)

problem(
    "longest-distinct-stretch", "Longest Distinct Stretch", "medium", ["strings", "sliding-window"], ["swe", "backend", "frontend"],
    """
One line of lowercase English letters (length 1 to 10^5). Print the length of the longest contiguous part
of it in which no letter appears twice.
""",
    """
s = input().strip()
last = {}
best = start = 0
for i, c in enumerate(s):
    if last.get(c, -1) >= start:
        start = last[c] + 1
    last[c] = i
    best = max(best, i - start + 1)
print(best)
""",
    ["abcabcbb\n", "bbbb\n", "pwwkew\n", "a\n", "abcdefghijklmnopqrstuvwxyz\n",
     "".join(rng.choice("abcdefghij") for _ in range(30000)) + "\n"],
)


def intervals_input(n, span):
    rows = []
    for _ in range(n):
        a = rng.randint(0, span)
        rows.append(f"{a} {a + rng.randint(0, span // 20 + 1)}")
    return f"{n}\n" + "\n".join(rows) + "\n"


problem(
    "merge-time-slots", "Merge Time Slots", "medium", ["sorting", "intervals"], ["swe", "backend"],
    """
The first line holds n (1 ≤ n ≤ 10^5). Each of the next n lines holds a slot "a b" with 0 ≤ a ≤ b ≤ 10^9.
Slots that overlap or touch (one ends exactly where the next starts) merge into one.
Print the number of merged slots on the first line, then each merged slot "a b" on its own line, sorted by start.
""",
    """
import sys
d = sys.stdin.read().split()
n = int(d[0])
slots = sorted((int(d[1 + 2 * i]), int(d[2 + 2 * i])) for i in range(n))
merged = []
for a, b in slots:
    if merged and a <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], b)
    else:
        merged.append([a, b])
print(len(merged))
print("\\n".join(f"{a} {b}" for a, b in merged))
""",
    ["4\n1 3\n2 6\n8 10\n15 18\n", "2\n1 4\n4 5\n", "1\n5 5\n", "3\n10 20\n0 1\n2 3\n",
     intervals_input(2000, 100000)],
)

problem(
    "anagram-groups", "Anagram Groups", "medium", ["strings", "hashing"], ["swe", "backend"],
    """
The first line holds n (1 ≤ n ≤ 10^5). The next line holds n lowercase words separated by spaces (each 1 to 20 letters).
Two words are in the same group when one is a rearrangement of the other's letters.
Print the number of groups.
""",
    """
import sys
d = sys.stdin.read().split()
n = int(d[0])
print(len({"".join(sorted(w)) for w in d[1:1 + n]}))
""",
    ["6\neat tea tan ate nat bat\n", "1\nabc\n", "3\nab ba ab\n", "4\nlisten silent enlist google\n",
     "20000\n" + " ".join("".join(rng.sample("abcdef", rng.randint(1, 4))) for _ in range(20000)) + "\n"],
)

problem(
    "kth-largest", "K-th Largest", "medium", ["sorting", "heaps"], ["swe", "backend"],
    """
The first line holds n and k (1 ≤ k ≤ n ≤ 10^5). The second line holds n integers between -10^9 and 10^9.
Print the k-th largest value, counting repeated values separately (so in 5 5 3, the 2nd largest is 5).
""",
    """
import sys, heapq
d = sys.stdin.read().split()
n, k = int(d[0]), int(d[1])
print(heapq.nlargest(k, map(int, d[2:2 + n]))[-1])
""",
    ["6 2\n3 2 1 5 6 4\n", "3 2\n5 5 3\n", "1 1\n-7\n", "5 5\n9 8 7 6 5\n",
     "30000 1234\n" + ints(rng.randint(-10**9, 10**9) for _ in range(30000)) + "\n"],
)

problem(
    "fewest-coins", "Fewest Coins", "medium", ["dynamic-programming"], ["swe", "backend"],
    """
The first line holds m and x (1 ≤ m ≤ 100, 0 ≤ x ≤ 10^4). The second line holds m distinct coin values between 1 and 10^4.
You may use each coin value as many times as you like. Print the fewest coins that add up to exactly x, or -1 if it can't be done.
""",
    """
import sys
d = sys.stdin.read().split()
m, x = int(d[0]), int(d[1])
coins = list(map(int, d[2:2 + m]))
INF = float("inf")
best = [0] + [INF] * x
for v in range(1, x + 1):
    for c in coins:
        if c <= v and best[v - c] + 1 < best[v]:
            best[v] = best[v - c] + 1
print(best[x] if best[x] != INF else -1)
""",
    ["3 11\n1 2 5\n", "1 3\n2\n", "2 0\n4 7\n", "3 6\n1 3 4\n", "4 9999\n7 13 29 97\n", "2 10000\n9999 2\n"],
)


def grid_input(r, c, p):
    rows = ["".join("#" if rng.random() < p else "." for _ in range(c)) for _ in range(r)]
    return f"{r} {c}\n" + "\n".join(rows) + "\n"


problem(
    "count-islands", "Count the Islands", "medium", ["graphs", "bfs"], ["swe", "backend"],
    """
The first line holds r and c (1 ≤ r, c ≤ 500). Each of the next r lines holds c characters: '#' is land and '.' is water.
Land cells that touch up, down, left or right belong to the same island. Print the number of islands.
""",
    """
import sys
from collections import deque
d = sys.stdin.read().split()
r, c = int(d[0]), int(d[1])
g = [list(row) for row in d[2:2 + r]]
count = 0
for i in range(r):
    for j in range(c):
        if g[i][j] == "#":
            count += 1
            g[i][j] = "."
            q = deque([(i, j)])
            while q:
                a, b = q.popleft()
                for na, nb in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if 0 <= na < r and 0 <= nb < c and g[na][nb] == "#":
                        g[na][nb] = "."
                        q.append((na, nb))
print(count)
""",
    ["4 5\n##...\n##..#\n...##\n#....\n", "1 1\n.\n", "3 3\n###\n#.#\n###\n", "2 4\n#.#.\n.#.#\n",
     grid_input(300, 300, 0.45)],
)

# ---------------------------------------------------------------- hard

problem(
    "longest-rising-sequence", "Longest Rising Sequence", "hard", ["dynamic-programming", "binary-search"], ["swe", "backend"],
    """
The first line holds n (1 ≤ n ≤ 10^5). The second line holds n integers between -10^9 and 10^9.
Choose some of them, keeping their order, so that each chosen value is strictly bigger than the one before.
Print the largest number of values you can choose. An O(n^2) solution is too slow for the biggest tests.
""",
    """
import sys
from bisect import bisect_left
d = sys.stdin.read().split()
n = int(d[0])
tails = []
for x in map(int, d[1:1 + n]):
    i = bisect_left(tails, x)
    if i == len(tails):
        tails.append(x)
    else:
        tails[i] = x
print(len(tails))
""",
    ["8\n10 9 2 5 3 7 101 18\n", "4\n7 7 7 7\n", "1\n5\n", "6\n1 2 3 4 5 6\n",
     "30000\n" + ints(rng.randint(-10**9, 10**9) for _ in range(30000)) + "\n"],
)


def maze_input(r, c, p):
    rows = [["#" if rng.random() < p else "." for _ in range(c)] for _ in range(r)]
    rows[0][0] = "S"
    rows[r - 1][c - 1] = "E"
    return f"{r} {c}\n" + "\n".join("".join(row) for row in rows) + "\n"


problem(
    "shortest-way-out", "Shortest Way Out", "hard", ["graphs", "bfs"], ["swe", "backend"],
    """
The first line holds r and c (1 ≤ r, c ≤ 1000). Each of the next r lines holds c characters:
'S' is the start (exactly one), 'E' is the exit (exactly one), '#' is a wall and '.' is open floor.
Each step moves up, down, left or right onto a cell that is not a wall.
Print the fewest steps from S to E, or -1 if E can't be reached.
""",
    """
import sys
from collections import deque
d = sys.stdin.read().split()
r, c = int(d[0]), int(d[1])
g = d[2:2 + r]
for i in range(r):
    j = g[i].find("S")
    if j >= 0:
        start = (i, j)
dist = [[-1] * c for _ in range(r)]
dist[start[0]][start[1]] = 0
q = deque([start])
ans = -1
while q:
    a, b = q.popleft()
    if g[a][b] == "E":
        ans = dist[a][b]
        break
    for na, nb in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
        if 0 <= na < r and 0 <= nb < c and g[na][nb] != "#" and dist[na][nb] < 0:
            dist[na][nb] = dist[a][b] + 1
            q.append((na, nb))
print(ans)
""",
    ["3 4\nS..#\n.#..\n...E\n", "2 2\nS#\n#E\n", "1 2\nSE\n", "3 3\nS#E\n.#.\n...\n",
     maze_input(400, 400, 0.25)],
)

problem(
    "fewest-edits", "Fewest Edits", "hard", ["dynamic-programming", "strings"], ["swe", "backend"],
    """
Two lines, each a lowercase word of 1 to 2000 letters. One edit inserts a letter, deletes a letter or replaces
one letter with another. Print the fewest edits that turn the first word into the second.
""",
    """
a = input().strip()
b = input().strip()
prev = list(range(len(b) + 1))
for i, ca in enumerate(a, 1):
    cur = [i] + [0] * len(b)
    for j, cb in enumerate(b, 1):
        cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb))
    prev = cur
print(prev[-1])
""",
    ["kitten\nsitting\n", "abc\nabc\n", "a\nb\n", "horse\nros\n", "intention\nexecution\n",
     "".join(rng.choice("abcd") for _ in range(800)) + "\n" + "".join(rng.choice("abcd") for _ in range(700)) + "\n"],
)


def run(solution, stdin):
    res = subprocess.run([sys.executable, "-c", solution], input=stdin, capture_output=True, text=True, timeout=60)
    if res.returncode != 0:
        raise SystemExit(f"solution failed:\n{res.stderr}")
    return res.stdout.rstrip("\n")


def main():
    out = []
    for p in PROBLEMS:
        tests = [{"input": i, "expected_output": run(p["solution"], i)} for i in p["inputs"]]
        out.append({
            "source_id": f"seed/{p['slug']}",
            "title": p["title"],
            "difficulty": p["difficulty"],
            "tags": p["tags"],
            "roles": p["roles"],
            "description": p["description"],
            "test_cases": tests,
            "solution_code": p["solution"],
            "language": "python",
        })
        print(f"{p['difficulty']:6} {p['title']}: {len(tests)} tests")
    with open(OUT, "w") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {len(out)} problems to {os.path.relpath(OUT)}")


if __name__ == "__main__":
    main()
