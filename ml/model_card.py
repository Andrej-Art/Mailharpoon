"""License and attribution of a model card. The training scripts write a new card on every run and cannot know either,
so they take them over from the card in this directory. A card without them stops the script before it trains."""

import json
from pathlib import Path

CARDS = Path(__file__).resolve().parent
KEEP = ("license", "attribution")


def licence_of(name: str, cards: Path = CARDS) -> dict:
    """The first fields of the new card, from the card of the same name that is in the repository now."""
    path = cards / name
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    missing = [k for k in KEEP if not old.get(k)]
    if missing:
        raise SystemExit(f"{path}: no {' and no '.join(missing)}; add it before training (see LICENSE.md and NOTICE.md)")
    print(f"{name}: license and attribution are taken over unchanged. If this run uses other data, correct them in the card and in NOTICE.md.")
    return {k: old[k] for k in KEEP}
