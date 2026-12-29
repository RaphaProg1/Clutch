"""Private, offline baseline for supervised classification. No production weights."""
import argparse
import csv
import json
from pathlib import Path
import re

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "datasets"
FIELDS = ("file", "session", "ms", "label")


def collect(path, session, step):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", session) or step < 250:
        raise ValueError("Use a unique session slug and step >= 250 ms")
    path = Path(path).resolve(strict=True)
    if not path.is_file() or path.suffix.lower() != ".mp4":
        raise ValueError("Local MP4 required")
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ValueError("Unreadable video")
    out = ROOT / session
    out.mkdir(parents=True, exist_ok=False)
    try:
        with (out / "labels.csv").open("x", newline="", encoding="utf8") as file:
            writer = csv.writer(file)
            writer.writerow(FIELDS)
            next_ms = 0
            while True:
                ok, frame = cap.read()
                if not ok:
                    break
                ms = round(cap.get(cv2.CAP_PROP_POS_MSEC))
                if ms >= next_ms:
                    name = f"{ms:010}.png"
                    if not cv2.imwrite(str(out / name), cv2.resize(frame, (320, 180))):
                        raise OSError("Failed to write image")
                    writer.writerow([name, session, ms, ""])
                    next_ms = ms + step
    finally:
        cap.release()


def features(image):
    return cv2.resize(image, (24, 14), interpolation=cv2.INTER_AREA).flatten().astype(float) / 255


def examples(sessions, annotate=False):
    for session in sessions:
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", session):
            raise ValueError("Invalid session")
        path = ROOT / session / "labels.csv"
        with path.open(encoding="utf8") as file:
            rows = list(csv.DictReader(file))
        for row in rows:
            if not re.fullmatch(r"\d+\.png", row["file"]) or row["session"] != session:
                raise ValueError("Invalid manifest")
            frame = cv2.imread(str(path.parent / row["file"]), cv2.IMREAD_GRAYSCALE)
            if frame is None:
                raise ValueError("Missing frame")
            if annotate and not row["label"]:
                cv2.imshow("CLUTCH | 1 positive, 0 negative, Esc quit", frame)
                key = cv2.waitKey(0)
                if key == 27:
                    return
                if key in (48, 49):
                    row["label"] = chr(key)
                    temp = path.with_suffix(".partial")
                    with temp.open("w", newline="", encoding="utf8") as out:
                        writer = csv.DictWriter(out, FIELDS)
                        writer.writeheader()
                        writer.writerows(rows)
                    temp.replace(path)
            if row["label"] in ("0", "1"):
                yield features(frame), int(row["label"])


def train(sessions):
    data = list(examples(sessions))
    if {label for _, label in data} != {0, 1}:
        raise ValueError("Label both classes first")
    centers = np.stack([np.mean([x for x, y in data if y == k], axis=0) for k in range(2)])
    np.savez(ROOT / "baseline.npz", centers=centers, sessions=sessions)


def validate(sessions):
    with np.load(ROOT / "baseline.npz", allow_pickle=False) as saved:
        if set(saved["sessions"]) & set(sessions):
            raise ValueError("Hold out entire sessions")
        table = np.zeros((2, 2), dtype=int)
        for x, y in examples(sessions):
            pred = np.argmin(np.linalg.norm(saved["centers"] - x, axis=1))
            table[y, pred] += 1
    if min(table.sum(axis=1)) == 0:
        raise ValueError("Need both classes in validation")
    tn, fp, fn, tp = map(int, table.flatten())
    return dict(tn=tn, fp=fp, fn=fn, tp=tp, precision=tp/(tp+fp) if tp+fp else None,
                recall=tp/(tp+fn))


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("command", choices=["collect", "annotate", "train", "validate"])
    cli.add_argument("sessions", nargs="+")
    cli.add_argument("--video")
    cli.add_argument("--step", type=int, default=1000)
    args = cli.parse_args()
    if args.command == "collect":
        if len(args.sessions) != 1 or not args.video:
            cli.error("collect needs one session and --video")
        collect(args.video, args.sessions[0], args.step)
    elif args.command == "annotate":
        list(examples(args.sessions, True))
    elif args.command == "train":
        train(args.sessions)
    else:
        print(json.dumps(validate(args.sessions)))