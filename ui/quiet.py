"""JavaScript without its comments and indentation. The glue Rune brings is one third of both, and a phone has to
fetch it before anything else starts. Nothing is renamed or moved.
"""
import re

# After one of these a slash begins a pattern, and does not divide.
BEFORE_PATTERN = "(,=:[!&|?{};+-*%<>~^"


def quiet(js: str) -> str:
    whole = []          # (from, to, is it a comment) of everything that is not plain code
    last = ""           # the last letter of code that is no space

    def text(i: int) -> int:
        """From inside `…` to behind it. What stands in ${…} is code again."""
        while js[i] != "`":
            i = code(i + 2, True) if js.startswith("${", i) else i + (2 if js[i] == "\\" else 1)
        return i + 1

    def pattern(i: int) -> int:
        """From inside /…/ to behind it. A slash in […] does not end it."""
        among = False
        while js[i] != "/" or among:
            if js[i] == "\n":
                raise ValueError("a pattern without an end: " + js[i - 60:i])
            among = js[i] == "[" or among and js[i] != "]"
            i += 2 if js[i] == "\\" else 1
        return i + 1

    def code(i: int, inside: bool = False) -> int:
        nonlocal last
        deep = 0
        while i < len(js):
            c, end = js[i], 0
            if js.startswith("//", i):
                end = js.find("\n", i)
                end = len(js) if end < 0 else end
                whole.append((i, end, True))
                i = end
                continue
            if js.startswith("/*", i):
                end = js.index("*/", i) + 2
                whole.append((i, end, True))
                i = end
                continue
            if c in "'\"":
                end = i + 1
                while js[end] != c:
                    end += 2 if js[end] == "\\" else 1
                end += 1
            elif c == "`":
                end = text(i + 1)
            elif c == "/" and (not last or last in BEFORE_PATTERN or re.search(r"\b(return|typeof|case|of|in)\s*$", js[max(0, i - 12):i])):
                end = pattern(i + 1)
            if end:
                whole.append((i, end, False))
                i, last = end, "x"
                continue
            if inside and c in "{}":
                if c == "}" and not deep:
                    return i + 1
                deep += 1 if c == "{" else -1
            if not c.isspace():
                last = c
            i += 1
        return i

    code(0)
    out, at = [], 0
    for start, end, comment in sorted(whole):
        if start < at:
            continue    # inside `…`, which stays as it is
        out.append(re.sub(r"[ \t]*\n\s*", "\n", js[at:start]))
        if not comment:
            out.append(js[start:end])
        elif js[start + 1] == "*":
            # It parts two words, and two lines when it has more than one.
            out.append("\n" if "\n" in js[start:end] else " ")
        at = end
    return "".join([*out, re.sub(r"[ \t]*\n\s*", "\n", js[at:])])
