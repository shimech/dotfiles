#!/usr/bin/env python3
"""dotfiles で管理する Codex 設定の断片を ~/.codex/config.toml にマージする。

~/.codex/config.toml は Codex 自身も書き込むので丸ごとリンクせず、断片に書いたキーだけを
上書きする。それ以外の行（コメントや並び順を含む）はそのまま残す。断片の値は 1 行で書くこと。

usage: merge-codex-config.py <fragment.toml> <target config.toml>
"""

import re
import sys
import tomllib
from pathlib import Path

TABLE = re.compile(r"^\s*\[([^\[\]]+)\]\s*(#.*)?$")
ANY_HEADER = re.compile(r"^\s*\[")
KEY = re.compile(r"^\s*([A-Za-z0-9_-]+)\s*=")


def parse_fragment(text: str) -> list[tuple[str, str, str]]:
    """断片を (テーブル名, キー, 行) の並びにする。"""
    table = None
    entries = []
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if m := TABLE.match(line):
            table = m.group(1).strip()
        elif (m := KEY.match(line)) and table is not None:
            entries.append((table, m.group(1), line.strip()))
        else:
            sys.exit(f"unsupported line in fragment: {line!r}")
    return entries


def set_key(lines: list[str], table: str, key: str, line: str) -> None:
    start = next(
        (i for i, l in enumerate(lines) if (m := TABLE.match(l)) and m.group(1).strip() == table),
        None,
    )
    if start is None:
        if lines and lines[-1].strip():
            lines.append("")
        lines += [f"[{table}]", line]
        return
    end = next((i for i in range(start + 1, len(lines)) if ANY_HEADER.match(lines[i])), len(lines))
    body = [l for l in lines[start + 1 : end] if not ((m := KEY.match(l)) and m.group(1) == key)]
    lines[start + 1 : end] = [line, *body]


def lookup(doc: dict, table: str, key: str):
    for part in table.split("."):
        doc = doc.get(part, {})
    return doc.get(key)


def main() -> None:
    fragment_path, target_path = map(Path, sys.argv[1:3])
    fragment_text = fragment_path.read_text()
    expected = tomllib.loads(fragment_text)
    target_text = target_path.read_text() if target_path.exists() else ""

    lines = target_text.splitlines()
    entries = parse_fragment(fragment_text)
    for table, key, line in entries:
        set_key(lines, table, key, line)
    merged = "\n".join(lines) + "\n"

    # 書き込む前に、結果が TOML として読めて断片の値になっていることを確かめる
    actual = tomllib.loads(merged)
    for table, key, _ in entries:
        if lookup(actual, table, key) != lookup(expected, table, key):
            sys.exit(f"merge check failed: {table}.{key}")

    if merged != target_text:
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_text(merged)
        print(f"merged {len(entries)} key(s) into {target_path}")


if __name__ == "__main__":
    main()
