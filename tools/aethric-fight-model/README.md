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

## Gear and hits (for gear and damage models)

Newer rows also carry what the win-chance model does not use yet (older rows have no `gear` / `hits`):

- **`gear`**: the loadout as the fight opened, per slot (`weapon`, `ward`, `head`, `torso`, `legs`, `acc`, `acc2`; `null` = empty): item `id` (language-independent; names follow the game's language), `name`, `quality`, `level`, `element`, and the non-zero `power` and bonuses (`attack`, `magic`, `defense`, `magic_defense`, `hp`, `mana`, `ward`, `dex`, `crit`, `foresight`; the item's `*_bonus` fields).
- **`hits`**: every hit in order, at most 80 per fight: `by` (`me`, `ally` = party member or follower, `foe` = a hit on the hero), `dmg`, and when set `ward` (ward damage), `crit`, `miss`, `weak` / `strong` / `immune` (element), `heal`, `act` (the action's name, e.g. a spell). A dungeon run's hits are split per foe. `dmg` is the whole hit as the game reports it, overkill included. On the test warrior, physical hits killed foes without breaking their ward (1,100 HP + 550 ward, killed by one 1,648 hit), so compare `dmg` with the foe's `hp`, not `hp` + ward. Monsters' status moves (Poison, Defend) show up as `foe` hits with `dmg` 0.
- **CSV** has `gear_<slot>` columns (`Name +level [element]`) and a `hits` column (`me:626cw/100 foe:238`: c crit, m miss, w weak, s strong, i immune, hN healed, /N ward damage). JSON and Compressed copies carry the full fields.

XP per minute for a loadout comes from `exp` over the time between fights (`ts` of one row to the next), so it counts searching and healing as well as fighting (`ms`).
