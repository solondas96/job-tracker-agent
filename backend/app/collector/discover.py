"""Find company job boards: `python -m app.collector.discover OUT`. Run by the "Find company boards" workflow.

The addresses come from the newest index of Common Crawl, an open archive of the web. Each board is then
opened once, and the ones that answer are written to OUT, which replaces `app/boards.txt`.
"""

import gzip
import re
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from app.collector.http import FeedError, get_json, make_client, request
from app.collector.sources.companies import KINDS

INDEX = "https://data.commoncrawl.org/cc-index/collections"
# The start of the index key for each hiring site. The index is sorted by it, so only a few blocks are needed.
PREFIXES = {
    "greenhouse": ("io,greenhouse,boards)/", "io,greenhouse,job-boards)/"),
    "ashby": ("com,ashbyhq,jobs)/",),
    "smartrecruiters": ("com,smartrecruiters,jobs)/", "com,smartrecruiters,careers)/"),
    "workable": ("com,workable,apply)/",),
    "recruitee": ("com,recruitee,",),
}
CHECKS = {
    "greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}",
    "ashby": "https://api.ashbyhq.com/posting-api/job-board/{}",
    "smartrecruiters": "https://api.smartrecruiters.com/v1/companies/{}/postings?limit=1",
    "workable": "https://apply.workable.com/api/v1/widget/accounts/{}",
    "recruitee": "https://{}.recruitee.com/api/offers/",
}
# Seconds for opening the boards. Any left over are kept, and the daily check finds out.
CHECK_FOR = 15 * 60
CASE_MATTERS = {"ashby", "smartrecruiters"}
NOT_A_COMPANY = re.compile(
    r"^(embed|www|api|docs|j|jobs|careers?|app|help|support|static|assets|robots|sitemap)$"
    r"|\b(demo|sandbox|test(ing)?|staging|example)\b|(sandbox|impltest|tester)$|\.(txt|xml|ico|js|css|php|html?)$",
    re.I,
)


def newest_crawl(client: httpx.Client) -> str:
    return get_json(client, "https://index.commoncrawl.org/collinfo.json", attempts=6)[0]["id"]


def find_blocks(client: httpx.Client, crawl: str) -> dict[str, list[tuple[str, int, int]]]:
    """The parts of the index that hold each hiring site: file, start and length."""
    blocks: dict[str, list[tuple[str, int, int]]] = {kind: [] for kind in PREFIXES}
    before: tuple[str, tuple[str, int, int]] | None = None
    with client.stream("GET", f"{INDEX}/{crawl}/indexes/cluster.idx", timeout=120) as response:
        response.raise_for_status()
        for line in response.iter_lines():
            key, file, start, length, *_ = line.split("\t")
            block = (file, int(start), int(length))
            for kind, prefixes in PREFIXES.items():
                for prefix in prefixes:
                    # The first addresses of a site can sit at the end of the block before.
                    if before and before[0] < prefix <= key and before[1] not in blocks[kind]:
                        blocks[kind].append(before[1])
                    if key.startswith(prefix) and block not in blocks[kind]:
                        blocks[kind].append(block)
            before = (key, block)
    return blocks


def boards_in(kind: str, lines: list[str]) -> set[str]:
    found = set()
    for line in lines:
        address = line.startswith(PREFIXES[kind]) and re.search(r'"url": "https?://([^/"]+)/?([^/?#"]*)', line)
        if not address:
            continue
        name = address[1].split(".")[0] if kind == "recruitee" else address[2]
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{1,60}", name) and not NOT_A_COMPANY.search(name):
            found.add(name if kind in CASE_MATTERS else name.lower())
    return found


def answers(client: httpx.Client, kind: str, board: str, stop_at: float) -> tuple[bool, str]:
    """Whether to keep the board, and what the site said."""
    if time.monotonic() > stop_at:
        return True, "not opened, out of time"
    try:
        status = request(client, CHECKS[kind].format(board), attempts=2).status_code
        return status == 200, str(status)
    except FeedError as error:
        return True, str(error)  # busy or down today, which says nothing about whether it exists


def main() -> None:
    lines = []
    with make_client() as client:
        crawl = newest_crawl(client)
        jobs = {}
        for kind, blocks in find_blocks(client, crawl).items():
            assert kind in KINDS
            boards: dict[str, str] = {}
            for file, start, length in blocks:
                part = request(
                    client,
                    f"{INDEX}/{crawl}/indexes/{file}",
                    headers={"Range": f"bytes={start}-{start + length - 1}"},
                )
                part.raise_for_status()
                for board in boards_in(kind, gzip.decompress(part.content).decode("utf-8", "replace").splitlines()):
                    boards.setdefault(board.lower(), board)
            print(f"{kind}: {len(boards)} addresses in {len(blocks)} blocks of {crawl}", flush=True)
            jobs |= {(kind, b): None for b in sorted(boards.values())}
        stop_at = time.monotonic() + CHECK_FOR
        # Each hiring site has its own workers, so a slow one does not hold up the others.
        pools = {kind: ThreadPoolExecutor(max_workers=6) for kind in PREFIXES}
        for kind, board in jobs:
            jobs[kind, board] = pools[kind].submit(answers, client, kind, board, stop_at)
        lines = [f"{kind} {board}" for (kind, board), job in jobs.items() if job.result()[0]]
    for (kind, said), count in sorted(Counter((kind, job.result()[1]) for (kind, _), job in jobs.items()).items()):
        print(f"{kind}: {count} said {said}")
    print("Boards kept:", dict(Counter(line.split()[0] for line in lines)))
    Path(sys.argv[1]).write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
