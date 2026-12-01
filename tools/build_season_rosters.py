#!/usr/bin/env python3
"""Build game cards from the attributed season data. See data/KBO-SOURCES.md."""
import argparse
import collections
import csv
import io
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
BAGS = ("C", "1B", "2B", "3B", "SS", "LF", "CF", "RF")
POSITION = dict(zip(("포수", "1루수", "2루수", "3루수", "유격수", "좌익수", "중견수", "우익수", "지명타자"), (*BAGS, "DH")))
RUNNERS = dict(zip(range(2009, 2026), "SK 삼성 SK SK 두산 넥센 삼성 NC 두산 두산 키움 두산 두산 키움 KT 삼성 한화".split()))
FIELDS = ("team", "id", "name", "role", "positions", "games", "hand", "avg", "hr", "era",
          "contact", "power", "control", "stuff", "stamina", "saves", "weight")

def read_rows(path):
    with open(path, encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))

def strip_season(name):
    return re.sub(r"^'?\d{2,4}\s*", "", name).strip()

def number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0

def ip_value(value):
    parts = str(value).split()
    if not parts:
        return 0
    if "/" in parts[-1]:
        num, den = parts.pop().split("/")
        return sum(map(number, parts)) + int(num) / int(den)
    return number(value)

def bounded(value, low, high):
    return max(low, min(high, round(value)))

def local_evidence(html):
    exact = collections.defaultdict(set)
    names = collections.defaultdict(set)
    previous = collections.defaultdict(set)
    pitch_roles = {}
    blocks = re.findall(r'<script type="text/plain" id="(?:csv:data/KBO_[^"]+|kboData)">\s*([^<]+)</script>', html)
    for block in blocks:
        for row in csv.DictReader(io.StringIO(block.replace("\ufeff", ""))):
            name = row.get("선수", "").strip()
            season = re.match(r"^'(\d\d)\s*", name)
            if not name:
                continue
            pos = row.get("기록 포지션", "").strip()
            if pos in POSITION:
                key = name if season else "'26 " + name
                exact[key].add(POSITION[pos])
                names[strip_season(name)].add(POSITION[pos])
            if season and "투수" in pos:
                pitch_roles[(row["구단"], strip_season(name))] = "SP" if "선발" in pos else "RP"
            if season and not row["구단"].endswith("올스타"):
                previous[row["구단"]].add(name)
    footer = re.search(r"const BPOS=(\{[^\n]+\});", html)
    if footer:
        for key, positions in json.loads(footer.group(1)).items():
            concrete = set(positions.split(",")) & set(BAGS)
            exact[key].update(concrete)
            names[strip_season(key)].update(concrete)
    return exact, names, previous, pitch_roles

def make_batter(row, display, exact, career, overrides):
    pos = row["Position"]
    if pos == "P" or number(row["PA"]) < 1:
        return None
    verified = set(overrides.get(row["Season"] + ":" + row["Id"], overrides.get(row["Id"], [])))
    season = exact.get(display, set())
    prior = career.get(row["Player"], set())
    if pos == "OF":
        outfield = {"LF", "CF", "RF"}
        options = ((season | verified) & outfield) or (prior & outfield)
    elif pos in BAGS:
        options = {pos} | (season & set(BAGS))
    else:
        options = set()
    positions = [pos] if pos in options else []
    positions.extend(p for p in BAGS if p in options and p != pos)
    if not positions:
        positions.append("DH")
    avg = number(row["AVG"])
    pa = number(row["PA"])
    scale = min(1, pa / 160)
    iso = max(0, number(row["SLG"]) - avg)
    contact = bounded(58 + (avg - .25) * 145 * scale, 25, 100)
    power = bounded(55 + (iso - .12) * 190 * scale, 20, 130)
    weight = pa * (number(row["OBP"]) + number(row["SLG"]) - .58)
    return dict(role="B", positions="|".join(positions), avg=row["AVG"], hr=row["HR"],
                contact=contact, power=power, weight=round(weight, 1))

def make_pitcher(row, known):
    ip, games = ip_value(row["IP"]), number(row["G"])
    if not ip or not games:
        return None
    era = number(row["ERA"])
    saves = int(number(row["SV"]))
    role = known or ("SP" if number(row["CG"]) or ip / games >= 2.8 else "RP")
    reliability = min(1, ip / 45)
    k9, bb9 = number(row["SO"]) * 9 / ip, number(row["BB"]) * 9 / ip
    control = bounded(67 + (3.5 - bb9) * 5.5 * reliability, 34, 96)
    stuff = bounded(65 + ((4.5 - era) * 3.1 + (k9 - 7) * 3.3) * reliability, 38, 97)
    stamina = bounded(78 + (ip / games - 4.3) * 5, 67, 94) if role == "SP" else bounded(47 + (ip / games - 1) * 6, 36, 66)
    return dict(role=role, positions="", era=row["ERA"], control=control, stuff=stuff,
                stamina=stamina, saves=saves, weight=round(ip * (5.6 - era) + saves * 3, 1))

def best_fielders(roster):
    by_pos = {p: sorted((r for r in roster if p in r["positions"].split("|")), key=lambda r: -float(r["weight"])) for p in BAGS}
    filled, used = {}, set()
    def select(left):
        if not left:
            return True
        fewest = min(left, key=lambda p: sum(r["id"] not in used for r in by_pos[p]))
        for card in by_pos[fewest]:
            if card["id"] in used:
                continue
            filled[fewest] = card
            used.add(card["id"])
            if select([p for p in left if p != fewest]):
                return True
            used.remove(card["id"])
            del filled[fewest]
        return False
    return filled if select(list(BAGS)) else None

def all_star(pool, title):
    batting = [r for r in pool if r["role"] == "B"]
    arms = [r for r in pool if r["role"] != "B"]
    best = best_fielders(batting)
    if best is None:
        raise ValueError(f"Insufficient positions for {title}")
    chosen = set()
    result = []
    def add(row, pos=None):
        if row["id"] in chosen:
            return
        chosen.add(row["id"])
        if pos:
            prev = row["positions"].split("|")
            row = dict(row, positions="|".join([pos, *(p for p in prev if p != pos)]))
        result.append(dict(row, team=title))
    for pos, row in best.items():
        add(row, pos)
    for row in sorted(batting, key=lambda r: -float(r["weight"])):
        if len(result) >= 15:
            break
        add(row)
    for role, count in (("SP", 4), ("RP", 4)):
        target = len(result) + count
        for row in sorted((r for r in arms if r["role"] == role), key=lambda r: -float(r["weight"])):
            if len(result) >= target:
                break
            add(row)
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batting")
    parser.add_argument("pitching")
    parser.add_argument("--check", action="store_true", help="Show roster gaps and do not save")
    args = parser.parse_args()
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    exact, career, prior, pitch_roles = local_evidence(html + (ROOT / "tools/legacy-rosters.html").read_text(encoding="utf-8"))
    overrides = json.loads((ROOT / "data" / "kbo-field-positions.json").read_text(encoding="utf-8"))
    pools = collections.defaultdict(list)
    names_by_season = collections.defaultdict(set)
    inputs = [read_rows(args.batting), read_rows(args.pitching)]
    for idx, source in enumerate(inputs):
        for row in source:
            if 2009 <= int(row["Season"]) <= 2026:
                names_by_season[(row["Season"], row["Player"], bool(idx))].add(row["Id"])
    for idx, source in enumerate(inputs):
        for row in source:
            year, team = int(row["Season"]), row["Team"]
            if not 2009 <= year <= 2026 or team in {"", "합계", "통산", "종합"}:
                continue
            club = f"{year} {team}"
            display = f"'{year % 100:02} {row['Player']}"
            names = names_by_season[(str(year), row["Player"], bool(idx))]
            opposite = names_by_season[(str(year), row["Player"], not bool(idx))]
            if len(names) > 1:
                display += f"({'투' if idx else '타'}{sorted(names).index(row['Id']) + 1})"
            elif opposite - names and display not in prior.get(club, set()):
                display += "(투)" if idx else "(타)"
            if idx:
                values = make_pitcher(row, pitch_roles.get((club, row["Player"])))
            else:
                values = make_batter(row, display, exact, career, overrides)
            if values:
                hand = row["BatThrow"].split("/")
                pools[club].append(dict(values, team=club, id=row["Id"], name=display,
                                        games=row["G"], hand=hand[-1 if idx else 0]))
    requested = {k for k in pools if 2016 <= int(k[:4]) <= 2025} | {f"{year} {team}" for year, team in RUNNERS.items()}
    assert len([x for x in requested if 2016 <= int(x[:4]) <= 2025]) == 100, sorted(requested)
    assert all(sum(team.startswith(str(year)) for team in requested) == 10 for year in range(2016, 2026))
    missing = []
    for club in sorted(requested):
        roster = pools[club]
        if club in prior:
            continue
        if best_fielders(roster) is None:
            missing.append(club)
            print(club, "/".join(f"{p}:{sum(p in r['positions'].split('|') for r in roster)}" for p in BAGS))
            print(" ", ", ".join(r["name"] + "=" + r["positions"] + "(" + r["id"] + ")" for r in roster if r["role"] == "B" and ("F" in r["positions"] or r["positions"]=="DH")))
        assert {"SP", "RP"} <= {r["role"] for r in roster}, club
    print(f"{len(requested)} season teams, {len(missing)} without complete fielding coverage")
    if args.check:
        return
    if missing:
        raise SystemExit("Unmatched teams: " + ", ".join(missing))
    final = [r for club in sorted(requested) for r in pools[club]]
    for start, end, title in ((2010, 2019, "2010년대 올스타"), (2020, 2026, "2020년대 올스타")):
        final.extend(all_star([r for club, pool in pools.items() if start <= int(club[:4]) <= end for r in pool], title))
    with open(ROOT / "data" / "kbo-seasons.csv", "w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(final)

if __name__ == "__main__":
    main()
