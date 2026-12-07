"""Replay producer: stream a dataset's test set (last 30%) line by line into the Redis stream.

    python -m src.streaming.replay hdfs --rate 500
    python -m src.streaming.replay bgl --rate 2000 --limit 100000
    python -m src.streaming.replay openssh --rate 500      # Loghub OpenSSH, no labels
    python -m src.streaming.replay apache --rate 200       # Loghub Apache error log, no labels

HDFS: lines that mention a test block (blocks are in first-appearance order, so the test blocks are those after
the 70% cut). BGL: every line from the first test window on; the detector numbers its 20-line windows from
that window, so window ids match the offline ones. OpenSSH: every line from the first line of the first test
minute on (1-minute windows). Apache: every line from the first test window on (20-line windows of parsed lines).
For OpenSSH and Apache the reset message also carries the line parser's state (year, last timestamp), so the
detector reads timestamps exactly as time_windows.parse_timed_log did. A "reset" message starts the replay and a "flush" message
ends it: after a complete replay the detector scores the blocks still open; after one cut short by --limit it
drops them, because a block cut off in the middle doesn't look like any training block. For HDFS, --limit picks the
first test blocks that fit in that many lines and sends all their lines, so the replay is complete and every block is
scored.
"""

import argparse
import json
import re
import time

import numpy as np
import pandas as pd
import redis
from tqdm import tqdm

from src.models.unsupervised import time_split
from src.features.time_windows import LOG_PATHS
from src.streaming.common import REDIS_URL, ROOT, STREAM, STREAM_MAXLEN, TIMED_DATASETS, TimedLogParser

RAW, PROCESSED = ROOT / "data" / "raw", ROOT / "data" / "processed"
BLOCK_RE = re.compile(r"blk_-?\d+")


def hdfs_lines(limit=None):
    """Test-set HDFS lines, in file order.

    With limit: only the first test blocks whose lines add up to at most `limit`, and all of their lines, so every
    replayed block is complete and gets scored (cutting the file at `limit` lines would leave every block open).
    The generator stops once the last line of those blocks has been sent.
    """
    columns = ["BlockId", "order"] + (["EventSequence"] if limit else [])
    _, test = time_split(pd.read_parquet(PROCESSED / "hdfs_sequences.parquet", columns=columns), 0.7)
    remaining = None
    if limit:
        lengths = test["EventSequence"].map(len).to_numpy()
        n_blocks = max(1, int(np.searchsorted(np.cumsum(lengths), limit, side="right")))
        test = test.iloc[:n_blocks]
        remaining = dict(zip(test["BlockId"], lengths[:n_blocks]))  # lines still to send per block
        left = int(lengths[:n_blocks].sum())
        print(f"hdfs: {n_blocks:,} complete test blocks, {left:,} lines", flush=True)
    test_blocks = set(test["BlockId"])
    with open(RAW / "HDFS" / "HDFS.log", encoding="utf-8", errors="replace") as f:
        for line in f:
            if "blk_" not in line:
                continue
            blocks = [b for b in dict.fromkeys(BLOCK_RE.findall(line)) if b in test_blocks]
            if not blocks:
                continue
            yield line.rstrip("\n")
            if remaining is not None:
                for b in blocks:  # counted once per block, as in hdfs_features
                    remaining[b] -= 1
                    left -= 1
                if left <= 0:
                    return


def bgl_lines(window_size=20):
    """(first test window, generator of BGL lines from that window on)."""
    n_windows = len(pd.read_parquet(PROCESSED / "bgl_sequences.parquet", columns=["window"]))
    first = int(n_windows * 0.7)  # same cut as time_split(train_frac=0.7)

    def lines():
        skip = first * window_size  # non-empty lines before the first test window, as counted in parse_bgl
        with open(RAW / "BGL" / "BGL.log", encoding="utf-8", errors="replace") as f:
            for line in f:
                if not line.strip():
                    continue
                if skip:
                    skip -= 1
                    continue
                yield line.rstrip("\n")

    return first, lines()


def timed_lines(source, window_size=20):
    """OpenSSH / Apache: (first test window, parser state before its first line, generator of lines from there on).

    The parser has to read the skipped lines anyway (OpenSSH year changes, Apache timestamps), so the state is
    only known once the generator reaches the first test line: the dict returned is filled in at that point.
    """
    dataset = TIMED_DATASETS[source]
    windows = pd.read_parquet(PROCESSED / f"{source}_sequences.parquet", columns=["window", "start_time"])
    _, test = time_split(windows, 0.7, "window")
    first, first_start = int(test["window"].iloc[0]), int(test["start_time"].iloc[0])
    state = {}

    def lines():
        parser, kept, started = TimedLogParser(dataset), 0, False
        with open(LOG_PATHS[dataset], encoding="utf-8", errors="replace") as f:
            for line in f:
                if not line.strip():
                    continue
                if not started:
                    before = parser.state()
                    ts, content, _ = parser(line)
                    if content is None:
                        continue
                    # OpenSSH: first line of the first test minute; Apache: first line after first * 20 parsed lines
                    started = ts // 60 * 60 >= first_start if source == "openssh" else kept >= first * window_size
                    kept += 1
                    if not started:
                        continue
                    state.update(before)
                yield line.rstrip("\n")

    return first, state, lines()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", choices=["hdfs", "bgl", "openssh", "apache"])
    parser.add_argument("--rate", type=float, default=500, help="lines per second")
    parser.add_argument("--limit", type=int, help="stop after this many lines")
    args = parser.parse_args()

    r = redis.Redis.from_url(REDIS_URL)
    state = None
    limit = args.limit
    if args.dataset == "hdfs":
        start, lines = 0, hdfs_lines(args.limit)
        limit = None  # hdfs_lines already stops after the last line of the chosen blocks: the replay is complete
    elif args.dataset == "bgl":
        start, lines = bgl_lines()
    else:
        start, state, lines = timed_lines(args.dataset)
        first_line = next(lines)  # reads up to the first test line, which fills in the parser state
        lines = _chain(first_line, lines)
    reset = {"source": args.dataset, "kind": "reset", "start": start}
    if state is not None:
        reset["state"] = json.dumps(state)
    r.xadd(STREAM, reset, maxlen=STREAM_MAXLEN, approximate=True)

    batch = max(1, int(args.rate / 10))  # send in batches 10 times a second
    sent, began = 0, time.monotonic()
    pipe = r.pipeline(transaction=False)
    with tqdm(total=args.limit, unit=" lines", desc=f"replay {args.dataset}", mininterval=5) as bar:
        for line in lines:
            pipe.xadd(STREAM, {"source": args.dataset, "kind": "line", "line": line}, maxlen=STREAM_MAXLEN, approximate=True)
            sent += 1
            if sent % batch == 0:
                pipe.execute()
                bar.update(batch)
                time.sleep(max(0.0, began + sent / args.rate - time.monotonic()))
            if limit and sent >= limit:
                break
        pipe.execute()
    complete = not (limit and sent >= limit)  # cut short: the detector drops the windows still open
    if args.dataset == "hdfs":
        print("hdfs: a block is scored when it is finished, so its alerts appear when the replay ends", flush=True)
    r.xadd(STREAM, {"source": args.dataset, "kind": "flush", "complete": int(complete)}, maxlen=STREAM_MAXLEN,
           approximate=True)
    print(f"sent {sent:,} lines in {time.monotonic() - began:.0f} s")


def _chain(first, rest):
    yield first
    yield from rest


if __name__ == "__main__":
    main()
