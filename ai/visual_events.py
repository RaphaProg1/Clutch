"""Offline OpenCV template detector for user-supplied HUD crops.

No Fortnite assets, footage or labels are distributed. A match is only reported
when the supplied visual marker is actually present in the decoded video.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np


KINDS = {"elimination", "death", "victory", "storm", "inventory", "shield", "health"}


def load_templates(folder: Path):
    root = folder.resolve(strict=True)
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, list) or len(manifest) > 32:
        raise ValueError("invalid template manifest")
    templates = []
    for item in manifest:
        if not isinstance(item, dict) or item.get("kind") not in KINDS:
            raise ValueError("invalid event kind")
        name = item.get("file")
        if not isinstance(name, str) or Path(name).name != name or not name.lower().endswith(".png"):
            raise ValueError("invalid template path")
        path = (root / name).resolve(strict=True)
        if path.parent != root or path.stat().st_size > 2_000_000:
            raise ValueError("template outside directory or too large")
        image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        if image is None or not (12 <= image.shape[0] <= 240 and 12 <= image.shape[1] <= 320):
            raise ValueError("invalid template size")
        if float(image.std()) < 12:
            raise ValueError("template lacks visual detail")
        threshold = float(item.get("threshold", 0.94))
        if not 0.85 <= threshold <= 0.999:
            raise ValueError("invalid threshold")
        templates.append((item["kind"], name, image, threshold))
    return templates


def detect(video: Path, folder: Path, sample_hz: int = 4):
    if sample_hz not in (2, 4, 8):
        raise ValueError("invalid sample rate")
    templates = load_templates(folder)
    if not templates:
        return []
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        raise ValueError("cannot decode video")
    fps = capture.get(cv2.CAP_PROP_FPS)
    if not 1 <= fps <= 300:
        capture.release()
        raise ValueError("invalid frame rate")
    interval = max(1, round(fps / sample_hz))
    events = []
    pending = {}
    active = set()
    misses = {}
    frame_number = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_number % interval:
                frame_number += 1
                continue
            ms = round(frame_number * 1000 / fps)
            # A fixed processing resolution keeps both template scale and cost explicit.
            gray = cv2.cvtColor(cv2.resize(frame, (640, 360), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
            for kind, name, template, threshold in templates:
                key = (kind, name)
                score = float(cv2.minMaxLoc(cv2.matchTemplate(gray, template, cv2.TM_CCOEFF_NORMED))[1])
                if not np.isfinite(score) or score < threshold:
                    pending.pop(key, None)
                    misses[key] = misses.get(key, 0) + 1
                    if misses[key] >= 2:
                        active.discard(key)
                    continue
                misses[key] = 0
                if key in active:
                    continue
                first, previous_score, count = pending.get(key, (ms, score, 0))
                count += 1
                if count >= 2:
                    events.append({"ms": first, "kind": kind, "confidence": round(min(previous_score, score), 4), "template": name})
                    active.add(key)
                    pending.pop(key, None)
                else:
                    pending[key] = (first, min(previous_score, score), count)
            frame_number += 1
    finally:
        capture.release()
    return sorted(events, key=lambda event: event["ms"])


def crop_marker(video: Path, ms: int, rectangle: tuple[int, int, int, int], output: Path):
    x, y, width, height = rectangle
    if ms < 0 or x < 0 or y < 0 or width < 12 or height < 12 or width > 320 or height > 240 or x + width > 640 or y + height > 360:
        raise ValueError("invalid crop")
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        raise ValueError("cannot decode video")
    try:
        fps = capture.get(cv2.CAP_PROP_FPS)
        if not 1 <= fps <= 300:
            raise ValueError("invalid frame rate")
        capture.set(cv2.CAP_PROP_POS_FRAMES, round(ms * fps / 1000))
        ok, frame = capture.read()
        if not ok:
            raise ValueError("frame unavailable")
        gray = cv2.cvtColor(cv2.resize(frame, (640, 360), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        crop = gray[y:y + height, x:x + width]
        if float(crop.std()) < 12:
            raise ValueError("marker lacks visual detail")
        if not cv2.imwrite(str(output), crop):
            raise ValueError("cannot write marker")
    finally:
        capture.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--templates", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--crop", action="store_true")
    parser.add_argument("--ms", type=int)
    parser.add_argument("--rect", nargs=4, type=int)
    args = parser.parse_args()
    if args.crop:
        if args.ms is None or args.rect is None:
            parser.error("--crop requires --ms and --rect")
        crop_marker(args.video, args.ms, tuple(args.rect), args.output)
    else:
        if args.templates is None:
            parser.error("--templates is required for detection")
        events = detect(args.video, args.templates)
        args.output.write_text(json.dumps(events, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
