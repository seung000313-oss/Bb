import argparse
import collections
import json
import re
import subprocess
from pathlib import Path

from build_season_rosters import ip_value, read_rows

ROOT = Path(__file__).resolve().parents[1]
TEAM_CODES = dict(zip(
    ("한화", "KIA", "KT", "LG", "롯데", "NC", "두산", "SSG", "삼성", "키움"),
    ("HH", "HT", "KT", "LG", "LT", "NC", "OB", "SK", "SS", "WO"),
))
PITCH_TYPES = {
    "직구": "포심", "투심": "투심", "싱커": "싱커", "커터": "커터", "슬라이더": "슬라이더",
    "스위퍼": "스위퍼", "커브": "커브", "체인지업": "체인지업", "포크": "포크",
    "슬러브": "슬러브", "너클볼": "너클볼",
}

# 2022 postseason preview reports these regular-season pitch measurements.
# https://m.news.nate.com/view/20221012n03059
PUBLISHED_PROFILES = {
    (2022, "WO", "68341"): (
        ("포심", 153, 43.1), ("슬라이더", 142, 29.5), ("커브", 129, 16.1), ("체인지업", 134, 10.7)
    ),
}


def qualified_innings(year):
    if year in (2013, 2014):
        return 128
    return 133 if year < 2013 else 144


def select_leaders(cards):
    two_sp = sorted(
        (pair for pair in cards if ip_value(pair[1]["IP"]) >= qualified_innings(int(pair[1]["Season"]))),
        key=lambda pair: (float(pair[1]["ERA"]), -ip_value(pair[1]["IP"]), pair[0]["id"], pair[0]["name"]),
    )[:2]
    relievers = [pair for pair in cards if pair[0]["role"] == "RP"]
    leaders = [(pair, f"SP{i}") for i, pair in enumerate(two_sp, 1)]
    for field in ("HLD", "SV"):
        candidates = [pair for pair in relievers if int(pair[1][field] or 0) > 0]
        if candidates:
            leaders.append((min(candidates, key=lambda pair: (
                -int(pair[1][field]), float(pair[1]["ERA"]), -ip_value(pair[1]["IP"]), pair[0]["id"]
            )), field))
    return leaders


def targets(pitching):
    base = subprocess.check_output(
        ["git", "show", "d028b49:index.html"], cwd=ROOT, encoding="utf-8",
    )
    old_clubs = set(re.findall(r"^(\d{4} [^,\n]+),", base, re.M))
    season_stats = collections.defaultdict(list)
    for row in pitching:
        if row["Team"] not in ("", "합계", "통산", "종합") and row["ERA"] not in ("", "-", "∞"):
            season_stats[row["Season"], row["Id"]].append(row)
    teams = collections.defaultdict(list)
    for card in read_rows(ROOT / "data/kbo-seasons.csv"):
        club = card["team"]
        if club in old_clubs or card["role"] == "B":
            continue
        match = re.match(r"^'(\d{2}) ", card["name"])
        if not match:
            raise ValueError(card)
        year = str(2000 + int(match[1]))
        stats = season_stats[year, card["id"]]
        if club.endswith("올스타"):
            # Match the exact card's season line, including split-season stints.
            stats = [s for s in stats if float(s["ERA"]) == float(card["era"])
                     and s["G"] == card["games"] and s["SV"] == card["saves"]]
        else:
            stats = [s for s in stats if s["Team"] == club[5:]]
        if len(stats) != 1:
            raise ValueError((card, stats))
        teams[club].append((card, stats[0]))
    return {club: select_leaders(cards) for club, cards in teams.items()}


def pitch_profiles(files, selected):
    import duckdb

    connection = duckdb.connect()
    connection.execute("CREATE TEMP TABLE wanted(year INTEGER, team VARCHAR, id VARCHAR, PRIMARY KEY(year, team, id))")
    keys = sorted({
        (int(s["Season"]), TEAM_CODES[s["Team"]], s["Id"])
        for entries in selected.values() for (_, s), _ in entries if s["Team"] in TEAM_CODES
    })
    connection.executemany("INSERT INTO wanted VALUES (?, ?, ?)", keys)
    source = connection.read_parquet([str(file) for file in files])
    rows = connection.sql("""
        SELECT year, team, id, _naver_pitch_name AS pitch, count(*) AS n, avg(release_speed_kmh)
        FROM source
        JOIN wanted ON year = cast(substr(game_date, 1, 4) AS INTEGER)
          AND team = CASE WHEN inning_topbot = 'top' THEN home_team ELSE away_team END
          AND id = pitcher
        WHERE release_speed_kmh BETWEEN 60 AND 175 AND _naver_pitch_name IS NOT NULL
        GROUP BY ALL
        ORDER BY year, team, id, n DESC, pitch
    """).fetchall()
    counts = collections.defaultdict(list)
    for year, team, pid, pitch, n, speed in rows:
        if pitch in PITCH_TYPES:
            counts[year, team, pid].append((PITCH_TYPES[pitch], n, speed))
    profiles = {}
    for key, pitches in counts.items():
        total = sum(n for _, n, _ in pitches)
        if total < 30:
            continue
        # The game supports five pitches. Keep the five with the most measurements,
        # excluding isolated labels except when needed to preserve a second pitch.
        common = [p for p in pitches if p[1] >= 5 and p[1] / total >= .01][:5]
        if len(common) < 2:
            common = [p for p in pitches if p[1] >= 5][:2]
        if len(common) < 2:
            continue
        profiles[key] = normalize_profile((pitch, round(speed), n) for pitch, n, speed in common)
    return profiles


def normalize_profile(pitches):
    pitches = list(pitches)
    total = sum(n for _, _, n in pitches)
    raw = [1000 * n / total for _, _, n in pitches]
    units = [int(p) for p in raw]
    for i in sorted(range(len(raw)), key=lambda i: units[i] - raw[i])[:1000 - sum(units)]:
        units[i] += 1
    return [[pitch, speed, u / 10] for (pitch, speed, _), u in zip(pitches, units)]


def main():
    parser = argparse.ArgumentParser(description="Update only v7.0 roster leaders from licensed pitch logs.")
    parser.add_argument("pitching_stats", type=Path)
    parser.add_argument("pitch_logs", nargs="+", type=Path)
    args = parser.parse_args()
    selected = targets(read_rows(args.pitching_stats))
    profiles = {key: normalize_profile(value) for key, value in PUBLISHED_PROFILES.items()}
    profiles.update(pitch_profiles(args.pitch_logs, selected))
    payload = {}
    report = collections.Counter()
    for club, entries in sorted(selected.items()):
        for (card, season), _ in entries:
            key = (int(season["Season"]), TEAM_CODES.get(season["Team"]), season["Id"])
            if key in profiles:
                record = payload.setdefault(club, {})
                record[f'{card["id"]}|{card["name"]}'] = profiles[key]
        report[club[:4]] += len({p["id"] for (p, _), _ in entries})
    asset = ROOT / "assets/pitch-profiles.js"
    with asset.open("w", encoding="utf-8", newline="\n") as f:
        f.write("// KBO regular-season pitch profiles. Sources and method: data/KBO-SOURCES.md.\n")
        f.write("const KBO_PITCH_PROFILES=Object.freeze({\n")
        for club, data in payload.items():
            f.write(f"{json.dumps(club, ensure_ascii=False)}:{json.dumps(data, ensure_ascii=False, separators=(',', ':'))},\n")
        f.write("});\n")
    print(f"{len(selected)} teams, {sum(report.values())} distinct team/card targets")
    print(f"{len(payload)} teams, {sum(map(len, payload.values()))} updated cards")
    print(dict(sorted(report.items())))
    for club in payload:
        print(club, len(payload[club]))


if __name__ == "__main__":
    main()
