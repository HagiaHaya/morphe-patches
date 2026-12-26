# Aethric fight model

`train.py` trains the **Win Chance** model shown on the battle screen by Quick Hacks
(Filters > Show Win Chance) from Battle Log exports.

```bash
uv run --with numpy --with scikit-learn python tools/aethric-fight-model/train.py \
    my-hero.json other-hero.csv            # report only
uv run --with numpy --with scikit-learn python tools/aethric-fight-model/train.py \
    my-hero.json other-hero.csv --write    # also write the model into giga-quickhacks.js
```

- **Inputs:** Battle Log exports from Filters > Battle Log: Download JSON / CSV, or the parts from **Prepare Copy** pasted into one text file (Compressed `GIGALOG1` lines, CSV parts with repeated headers, or JSON arrays one after another; parts may be in any order). Use one file per hero, because monster-kind history is kept per file.
- **Training data:** single-foe world, boss and dungeon fights. Raids, arena fights and fights with several foes are not used.
- **Label cleanup:** fights logged as `fled` with a dead foe were 1-turn wins dropped by the old tracker, so they count as wins. Rows whose "hero" stats equal the monster's were logged from the foe's turn before the hero-snapshot fix, and are skipped.
- **Model:** logistic regression over 14 features (the 14th, `kind_hit_frac`, is the hardest hit this monster kind dealt before, from `gigaFoeHits`). Each feature must also be computable from the live battle screen, so the chance can update every turn. The live code is `fightFeatures()` in `giga-quickhacks.js`, and its feature list must stay in the same order as `FEATURES`.
- **Report:** a time split (last 25% held out), with AUC, Brier score and accuracy. It compares the model against the base win rate and against a "this monster's win rate only" baseline, and shows calibration bins.
- **Output:** `--write` replaces the JSON between `// FIGHT_MODEL:BEGIN` and `// FIGHT_MODEL:END` in the script. Each Battle Log row also stores `win_chance` (the prediction at the fight's start), so a later export can check the shipped model against real outcomes.
