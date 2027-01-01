import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np

from ai.visual_events import crop_marker, detect


class VisualEventsTest(unittest.TestCase):
    def test_annotated_marker_is_detected_without_random_events(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            marker = np.random.default_rng(19).integers(20, 240, (32, 80), dtype=np.uint8)
            cv2.imwrite(str(root / "marker.png"), marker)
            (root / "manifest.json").write_text(json.dumps([{"kind": "elimination", "file": "marker.png", "threshold": 0.94}]), encoding="utf-8")
            video = root / "match.avi"
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"MJPG"), 8, (640, 360))
            self.assertTrue(writer.isOpened())
            for i in range(16):
                frame = np.full((360, 640, 3), 80, dtype=np.uint8)
                if 4 <= i <= 9:
                    frame[50:82, 100:180] = cv2.cvtColor(marker, cv2.COLOR_GRAY2BGR)
                writer.write(frame)
            writer.release()
            events = detect(video, root)
            self.assertEqual(len(events), 1)
            self.assertEqual(events[0]["kind"], "elimination")
            self.assertEqual(events[0]["ms"], 500)
            self.assertGreaterEqual(events[0]["confidence"], 0.94)
            crop_marker(video, 750, (100, 50, 80, 32), root / "from-video.png")
            self.assertTrue((root / "from-video.png").is_file())
            executable = Path("apps/desktop/src-tauri/resources/vision/clutch-vision-events/clutch-vision-events.exe")
            if executable.is_file():
                output = root / "events.json"
                subprocess.run([str(executable.resolve()), "--video", str(video), "--templates", str(root), "--output", str(output)], check=True, timeout=60)
                self.assertEqual(json.loads(output.read_text(encoding="utf-8")), events)

    def test_persistent_marker_and_reappearance(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            marker = np.random.default_rng(42).integers(20, 240, (32, 80), dtype=np.uint8)
            self.assertTrue(cv2.imwrite(str(root / "marker.png"), marker))
            (root / "manifest.json").write_text(json.dumps([{"kind": "elimination", "file": "marker.png"}]), encoding="utf-8")
            video = root / "persistent.avi"
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"MJPG"), 8, (640, 360))
            self.assertTrue(writer.isOpened())
            try:
                for i in range(80):
                    frame = np.full((360, 640, 3), 80, dtype=np.uint8)
                    if (4 <= i < 44 and i not in (20, 21)) or 52 <= i < 76:
                        frame[50:82, 100:180] = cv2.cvtColor(marker, cv2.COLOR_GRAY2BGR)
                    writer.write(frame)
            finally:
                writer.release()
            events = detect(video, root)
            self.assertEqual([e["ms"] for e in events], [500, 6500])

    def test_rejects_unsafe_template_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "manifest.json").write_text('[{"kind":"death","file":"../outside.png"}]', encoding="utf-8")
            with self.assertRaises(ValueError):
                detect(root / "missing.mp4", root)


if __name__ == "__main__":
    unittest.main()
