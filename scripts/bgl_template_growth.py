"""Growth of the number of BGL templates over the log.

Uses the parsed BGL data (data/processed/bgl_sequences.parquet: 20-line windows in file order, one event id per
line). The log is split into 100 equal parts by line position; for each part: the distinct templates seen so far
and the templates first seen in that part. The last partial window (fewer than 20 lines) is not in the parsed data.

    python scripts/bgl_template_growth.py
"""

from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PARTS = 100


def main():
    processed = ROOT / "data" / "processed"
    sequences = pd.read_parquet(processed / "bgl_sequences.parquet", columns=["window", "EventSequence"])
    events = np.concatenate(sequences.sort_values("window")["EventSequence"].to_numpy())
    n = len(events)

    # line position (0-based) where each template first appears
    codes, names = pd.factorize(events)  # codes are numbered in order of first appearance
    _, first = np.unique(codes, return_index=True)
    ends = np.array([n * p // PARTS for p in range(1, PARTS + 1)])  # part p covers lines [ends[p-1], ends[p])
    cumulative = np.searchsorted(first, ends, side="left")  # first is increasing
    growth = pd.DataFrame({"percent_of_log": range(1, PARTS + 1), "cumulative_templates": cumulative,
                           "new_templates": np.diff(cumulative, prepend=0)})
    growth.to_csv(ROOT / "docs" / "bgl_template_growth.csv", index=False)

    known = pd.read_csv(processed / "bgl_templates.csv")["EventId"]
    total = len(names)
    print(f"{n:,} lines, {total} templates in the sequences ({len(known)} in bgl_templates.csv, "
          f"not in the sequences: {sorted(set(known) - set(names)) or 'none'})")
    for p in [60, 70]:
        c = int(cumulative[p - 1])
        print(f"{p}% of the log: {c} templates so far, {total - c} first appear later")


if __name__ == "__main__":
    main()
