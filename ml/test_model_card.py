"""The training scripts keep license and attribution of the model cards. Needs no training libraries.
Run: python3 ml/test_model_card.py"""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from model_card import CARDS, licence_of

TRAINERS = {"train.py": "model-card.json", "train_platform.py": "platform-model-card.json",
            "train_page.py": "page-model-card.json", "train_page_text.py": "page-text-model-card.json"}


def quiet(*args):
    with contextlib.redirect_stdout(io.StringIO()):
        return licence_of(*args)


class ModelCard(unittest.TestCase):
    def test_every_card_has_both(self):
        for name in [*TRAINERS.values(), "message-model-card.json"]:
            card = json.loads((CARDS / name).read_text(encoding="utf-8"))
            self.assertEqual(quiet(name), {"license": card["license"], "attribution": card["attribution"]})

    def test_a_card_without_them_stops_the_training(self):
        with tempfile.TemporaryDirectory() as d:
            for old in (None, {}, {"license": "x"}, {"license": "x", "attribution": []}):
                if old is not None:
                    (Path(d) / "card.json").write_text(json.dumps(old), encoding="utf-8")
                with self.assertRaises(SystemExit):
                    quiet("card.json", Path(d))

    def test_every_training_script_uses_it(self):
        self.assertEqual({p.name for p in CARDS.glob("train*.py")}, set(TRAINERS))
        for script, name in TRAINERS.items():
            code = (CARDS / script).read_text(encoding="utf-8")
            self.assertIn(f'licence = licence_of("{name}")', code)
            self.assertIn("{**licence, **card}", code)

    def test_the_two_page_scripts_find_it_with_python_i(self):
        """python -I leaves the script folder out; these two are started that way."""
        for script in ("train_page.py", "train_page_text.py"):
            code = (CARDS / script).read_text(encoding="utf-8")
            self.assertLess(code.index("sys.path.insert(0, str(Path(__file__).resolve().parent))"), code.index("from model_card import"))


if __name__ == "__main__":
    unittest.main()
