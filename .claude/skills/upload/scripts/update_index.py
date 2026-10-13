#!/usr/bin/env python3
"""索引ページの manifest に entry を upsert し、テンプレートから HTML を再生成する。"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
MANIFEST_RE = re.compile(
    r'(<script type="application/json" id="manifest">)(.*?)(</script>)', re.S
)
TYPES = {
    "html": "html", "htm": "html", "pdf": "pdf", "svg": "svg",
    "png": "image", "jpg": "image", "jpeg": "image", "gif": "image", "webp": "image",
}
PLACEHOLDERS = ("__MANIFEST__", "__UPDATED__", "__COUNT__")


def die(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(2)


def load_current(path):
    try:
        with open(path, encoding="utf-8") as f:
            html = f.read()
    except OSError as e:
        die(f"cannot read --current: {e}")
    m = MANIFEST_RE.search(html)
    if not m:
        die("manifest not found in --current")
    try:
        data = json.loads(m.group(2))
    except ValueError as e:
        die(f"manifest is broken JSON: {e}")
    if not isinstance(data, list):
        die("manifest is not a JSON array")
    return data


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--current")
    ap.add_argument("--entry", action="append", default=[])
    ap.add_argument("--out", required=True)
    ap.add_argument("--template", default=os.path.join(here, "..", "template", "index.html"))
    a = ap.parse_args()

    manifest = load_current(a.current) if a.current else []
    before = len(manifest)

    try:
        with open(a.template, encoding="utf-8", newline="") as f:
            tpl = f.read()
    except OSError as e:
        die(f"cannot read template: {e}")
    if any(tpl.count(p) != 1 for p in PLACEHOLDERS):
        die("template must contain __MANIFEST__, __UPDATED__, __COUNT__ exactly once")

    now_dt = datetime.now(JST).replace(microsecond=0)
    now = now_dt.isoformat()
    by_url = {e.get("url"): e for e in manifest if isinstance(e, dict)}
    added = updated = 0

    for raw in a.entry:
        try:
            e = json.loads(raw)
        except ValueError as ex:
            die(f"--entry is not valid JSON: {ex}")
        if not isinstance(e, dict):
            die("--entry must be a JSON object")
        missing = [k for k in ("url", "folder", "path", "title") if not e.get(k)]
        if missing:
            die(f"--entry missing: {', '.join(missing)}")
        scope = e.get("scope", "member")
        if e["folder"] == "_index" or scope == "temporary":
            continue
        ext = os.path.splitext(e["path"])[1].lstrip(".").lower()
        rec = {
            "url": e["url"],
            "title": e["title"],
            "summary": e.get("summary", ""),
            "tags": e.get("tags", []),
            "scope": scope,
            "type": e.get("type") or TYPES.get(ext, "html"),
            "folder": e["folder"],
            "path": e["path"],
        }
        old = by_url.get(e["url"])
        if old is not None:
            # 省略された summary / tags で既存の値を消さない
            old.update({k: v for k, v in rec.items() if k not in ("summary", "tags") or k in e})
            old["updatedAt"] = now
            updated += 1
        else:
            rec["uploadedAt"] = now
            rec["updatedAt"] = now
            manifest.append(rec)
            by_url[rec["url"]] = rec
            added += 1

    if len(manifest) < before:
        die("output would have fewer entries than current")

    body = json.dumps(manifest, ensure_ascii=False, indent=1).replace("</", "<\\/")
    out = (
        tpl.replace("__UPDATED__", now_dt.strftime("%Y-%m-%d %H:%M"))
        .replace("__COUNT__", str(len(manifest)))
        .replace("__MANIFEST__", body)
    )
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w", encoding="utf-8", newline="") as f:
        f.write(out)
    print(f"index: {len(manifest)} entries (added {added}, updated {updated}) -> {a.out}")


if __name__ == "__main__":
    main()
