"""Explanations and the per-model trace of the detection service, on small hand-made inputs (no model packs needed)."""

import threading
from collections import Counter
from types import SimpleNamespace

import numpy as np
import pytest

from src.streaming.packs import Pack
from src.streaming.service import IP_RE, USER_RE, Detector
from src.streaming.windows import Window


def tiny_pack():
    pack = object.__new__(Pack)  # skip loading: only what the explanation helpers read
    pack.event_cols = ["E1", "E2", "E3", "E4"]
    pack.templates = {"E1": "Failed password for <USER>", "E2": "Accepted password for <USER>",
                      "E3": "Connection closed", "E4": "Server listening"}
    pack.normal_mean = np.array([1.0, 2.0, 5.0, 0.2])
    return pack


def test_deviation_events_lists_increases_before_decreases():
    # E1 far above normal, E2 a bit above, E3 missing (normal 5), E4 below but rare in normal windows (ignored)
    events = tiny_pack()._deviation_events(np.array([20.0, 3.0, 0.0, 0.0]))
    assert [e["event"] for e in events] == ["E1", "E2", "E3"]
    assert [e["count"] for e in events] == [20, 3, 0]


def test_summary_names_models_events_and_new_templates():
    top = [{"event": "E1", "template": "Failed password for <USER>", "count": 20, "normal_count": 1.0},
           {"event": "E3", "template": "Connection closed", "count": 0, "normal_count": 5.0},
           {"event": "E9", "template": "brand new message", "count": 2, "normal_count": 0.0, "unseen": True}]
    text = Pack._summary(["PCA", "Isolation Forest"], top, {})
    assert text.startswith("PCA, Isolation Forest flagged this window.")
    assert "More than normal: 'Failed password for <USER>' 20× (normal ≈ 1)" in text
    assert "Missing: 'Connection closed' 0× (normal ≈ 5)" in text
    assert "Never seen in normal training: 'brand new message' 2×" in text
    assert "More than normal: 'brand new message'" not in text


def test_summary_for_a_new_template_only():
    top = [{"event": "E9", "template": "brand new message", "count": 1, "normal_count": 0.0, "unseen": True}]
    assert Pack._summary([], top, {}).startswith("No model flagged this window")


def test_ips_and_ssh_users_are_extracted():
    lines = ["Failed password for invalid user admin from 183.62.140.253 port 39874 ssh2",
             "Failed password for root from 10.0.0.5 port 22 ssh2",
             "Invalid user test from 10.0.0.5",
             "pam_unix(sshd:auth): authentication failure; logname= uid=0 euid=0 tty=ssh ruser= rhost=1.2.3.4  user=root"]
    assert [IP_RE.findall(l) for l in lines] == [["183.62.140.253"], ["10.0.0.5"], ["10.0.0.5"], ["1.2.3.4"]]
    assert [USER_RE.findall(l) for l in lines] == [["admin"], ["root"], ["test"], ["root"]]


def test_entities_count_lines_per_ip_and_user():
    d = object.__new__(Detector)
    w = Window("ssh", 0)
    for i, raw in enumerate(["Failed password for root from 10.0.0.5 port 1 ssh2"] * 3 + ["Accepted password for bob from 10.0.0.9 port 2 ssh2"]):
        w.add("E1", i, raw, None, 0.0)
    assert d._entities(w) == {"ips": [("10.0.0.5", 3), ("10.0.0.9", 1)], "users": [("root", 3), ("bob", 1)]}


def test_trace_counts_every_model_against_the_label():
    d = object.__new__(Detector)  # only the trace state
    d.lock, d.trace, d.alerts, d.source_lines, d.last_id, d.session = threading.Lock(), {}, {}, Counter(), None, 0.0
    d.packs = {"hdfs": SimpleNamespace(mode="replay", detectors={"PCA": {}, "Random Forest": {}})}

    def v(pca, rf):
        return {"PCA": {"flagged": pca}, "Random Forest": {"flagged": rf}}

    # (PCA, RF, unseen events, true label): RF catches both anomalies, PCA one anomaly and one false alarm
    for pca, rf, unseen, label in [(True, True, [], 1), (False, True, ["E9"], 1), (True, False, [], 0), (False, False, [], 0)]:
        d._trace("hdfs", v(pca, rf), unseen, label)
    rows = {r["model"]: r for r in d.trace_report()["sources"][0]["models"]}

    assert (rows["Random Forest"]["tp"], rows["Random Forest"]["fp"], rows["Random Forest"]["fn"]) == (2, 0, 0)
    assert rows["Random Forest"]["f1"] == pytest.approx(1.0)
    assert (rows["PCA"]["tp"], rows["PCA"]["fp"], rows["PCA"]["fn"], rows["PCA"]["tn"]) == (1, 1, 1, 1)
    assert rows["PCA"]["precision"] == pytest.approx(0.5) and rows["PCA"]["recall"] == pytest.approx(0.5)
    assert rows["Any model"]["flagged"] == 3
    assert rows["New-template rule"]["tp"] == 1
