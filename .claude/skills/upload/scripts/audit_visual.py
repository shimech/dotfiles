#!/usr/bin/env python3
"""HTML が図解メイン・文字少なめかを判定するヒューリスティック監査。"""
import sys
from html.parser import HTMLParser

VOID = {"img", "br", "hr", "meta", "link", "input", "source", "col", "area", "base", "wbr"}
DIAGRAM = {"svg", "canvas", "img", "table"}
SKIP = {"script", "style", "head"}
BLOCKS = {"p", "li", "dd", "blockquote"}


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []  # (tag, is_diagram_or_skip)
        self.opaque = 0
        self.diagrams = 0
        self.prose = 0
        self.blocks = []  # [tag, text]で開いているブロック
        self.long = []
        self.sections = []  # [heading, diagram_count]
        self.in_h2 = False
        self.h2_text = ""

    def start(self, tag, attrs):
        cls = dict(attrs).get("class") or ""
        if tag in DIAGRAM or "mermaid" in cls:
            self.diagrams += 1
            if self.sections:
                self.sections[-1][1] += 1
            return True
        return tag in SKIP

    def handle_starttag(self, tag, attrs):
        opaque = self.start(tag, attrs)
        if tag in VOID:
            return
        self.stack.append((tag, opaque))
        if opaque:
            self.opaque += 1
        elif tag == "h2" and not self.opaque:
            self.in_h2, self.h2_text = True, ""
            self.sections.append(["", 0])
        elif tag in BLOCKS and not self.opaque:
            self.blocks.append([tag, ""])

    def handle_startendtag(self, tag, attrs):
        self.start(tag, attrs)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                break
        else:
            return
        while len(self.stack) > i:
            t, opaque = self.stack.pop()
            if opaque:
                self.opaque -= 1
            if t == "h2" and self.in_h2:
                self.in_h2 = False
                self.sections[-1][0] = self.h2_text.strip()
            if t in BLOCKS and self.blocks and self.blocks[-1][0] == t and not self.opaque:
                _, txt = self.blocks.pop()
                txt = "".join(txt.split())
                if len(txt) > 80:
                    self.long.append((txt[:20], len(txt)))

    def handle_data(self, data):
        if self.opaque:
            return
        self.prose += len("".join(data.split()))
        if self.in_h2:
            self.h2_text += data
        for b in self.blocks:
            b[1] += data


def audit(path):
    p = P()
    with open(path, encoding="utf-8", errors="replace") as f:
        p.feed(f.read())
    p.close()
    d, c = p.diagrams, p.prose
    ratio = c / d if d else float("inf")
    why = []
    if d == 0:
        why.append("図が 0 個")
    elif ratio > 300:
        why.append(f"地の文/図 = {ratio:.0f} 文字 (> 300)")
    if p.long:
        items = ", ".join(f"「{t}…」{n}字" for t, n in p.long[:5])
        why.append(f"80字超の段落 {len(p.long)} 件: {items}")
    bare = [h or "(無題)" for h, n in p.sections if n == 0]
    if bare:
        why.append(f"図の無い h2 節 {len(bare)} 件: " + ", ".join(bare[:5]))
    r = "inf" if d == 0 else f"{ratio:.0f}"
    head = f"{'WARN' if why else 'PASS'} {path}: diagrams={d} prose={c} chars/diagram={r}"
    return head, why


def main():
    if len(sys.argv) < 2:
        print("usage: audit_visual.py FILE...", file=sys.stderr)
        return 2
    code = 0
    for path in sys.argv[1:]:
        try:
            head, why = audit(path)
        except OSError as e:
            head, why = f"WARN {path}: unreadable", [str(e)]
        print(head)
        for w in why:
            print(f"  - {w}")
        code |= bool(why)
    return code


if __name__ == "__main__":
    sys.exit(main())
