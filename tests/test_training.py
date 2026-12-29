import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ai import dataset as d


class Training(unittest.TestCase):
    def test_holdout(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(d, "ROOT", Path(directory)):
            for name in ["train", "test"]:
                folder = d.ROOT / name
                folder.mkdir()
                (folder / "labels.csv").write_text(
                    f"file,session,ms,label\n0.png,{name},0,0\n1.png,{name},500,1\n")
                for index in (0, 1):
                    d.cv2.imwrite(str(folder / f"{index}.png"), d.np.full(
                        (36, 64), index*255, dtype=d.np.uint8))
            d.train(["train"])
            with self.assertRaises(ValueError):
                d.validate(["train"])
            self.assertEqual(d.validate(["test"])["tp"], 1)
