#!/usr/bin/env python3
"""Canonical starter for a Saidi Manager HTML patch script.

Copy this file for each patch. Set PATCH_NAME, BASE_MD5, BASE_BYTES,
REPLACEMENTS, and SEMANTIC_ASSERTIONS before use. The input must match the
pinned base exactly. There is no base-check bypass option.

Rebasing means re-deriving the edit and semantic checks from the new file,
not re-running an old patch against it.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import sys
from pathlib import Path
from typing import Callable


PATCH_NAME = "REPLACE_WITH_PATCH_NAME"
BASE_MD5 = "REPLACE_WITH_32_HEX_MD5"
BASE_BYTES = 0

# Each tuple is: name, exact anchor, replacement text, required anchor count.
# Add the exact edits for this patch. The script refuses if this remains empty.
REPLACEMENTS: list[tuple[str, str, str, int]] = []

# Each assertion must test a semantic postcondition on the resulting file,
# not merely confirm that an edit label or marker is present.
SEMANTIC_ASSERTIONS: list[tuple[str, Callable[[str], bool]]] = []

# Required review answer. Replace this placeholder with evidence from the
# callers before running the patch. This is separate from machine assertions.
CALLER_GUARD_REVIEW = "REPLACE_WITH_CALLSITE_ANALYSIS"

# Required manual review question for each patch:
# If a guard returns, refuses, or marks a candidate invalid, does every caller
# honor that result before using the candidate or continuing dependent work?
# Trace the call sites and record the answer above and with the patch review.


def refuse(message: str, code: int = 1) -> None:
    print(f"REFUSED: {message}", file=sys.stderr)
    raise SystemExit(code)


def md5(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


def validate_template() -> None:
    if PATCH_NAME == "REPLACE_WITH_PATCH_NAME" or not PATCH_NAME.strip():
        refuse("set PATCH_NAME before use")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", BASE_MD5):
        refuse("set BASE_MD5 to the exact expected base checksum")
    if not isinstance(BASE_BYTES, int) or BASE_BYTES <= 0:
        refuse("set BASE_BYTES to the exact expected base byte size")
    if not REPLACEMENTS:
        refuse("define at least one exact replacement")
    if not SEMANTIC_ASSERTIONS:
        refuse("define at least one semantic postcondition")
    if not CALLER_GUARD_REVIEW.strip() or CALLER_GUARD_REVIEW == "REPLACE_WITH_CALLSITE_ANALYSIS":
        refuse("complete the required guard/caller review")
    for i, item in enumerate(REPLACEMENTS, start=1):
        if len(item) != 4:
            refuse(f"replacement {i} must contain name, anchor, replacement, and count")
        name, anchor, replacement, count = item
        if not name or not anchor or not isinstance(count, int) or count <= 0:
            refuse(f"replacement {i} has incomplete metadata")
    for i, item in enumerate(SEMANTIC_ASSERTIONS, start=1):
        if len(item) != 2 or not item[0] or not callable(item[1]):
            refuse(f"semantic assertion {i} must contain a name and callable check")


def transform(source: str) -> tuple[str, list[str]]:
    result = source
    for name, anchor, replacement, expected_count in REPLACEMENTS:
        actual_count = result.count(anchor)
        if actual_count != expected_count:
            refuse(
                f"anchor {name!r} count is {actual_count}, expected {expected_count}",
                2,
            )
        result = result.replace(anchor, replacement, expected_count)

    passed: list[str] = []
    for name, check in SEMANTIC_ASSERTIONS:
        try:
            ok = bool(check(result))
        except Exception as exc:
            refuse(f"semantic assertion {name!r} raised {type(exc).__name__}", 3)
        if not ok:
            refuse(f"semantic assertion failed: {name}", 3)
        passed.append(name)
    return result, passed


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Apply one exact-base HTML patch and report its verified output."
    )
    parser.add_argument("input_html", type=Path)
    parser.add_argument("output_html", type=Path)
    # Deliberately define no option that skips the pinned base check.
    args = parser.parse_args()

    validate_template()
    try:
        base = args.input_html.read_bytes()
    except OSError as exc:
        refuse(f"cannot read input file: {exc}", 4)

    base_md5 = md5(base)
    base_bytes = len(base)
    if base_md5.lower() != BASE_MD5.lower() or base_bytes != BASE_BYTES:
        refuse(
            f"base mismatch: got md5={base_md5} bytes={base_bytes}; "
            f"expected md5={BASE_MD5.lower()} bytes={BASE_BYTES}",
            5,
        )

    try:
        source = base.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        refuse(f"input is not valid UTF-8: {exc}", 6)

    output, passed = transform(source)
    data = output.encode("utf-8")
    output_md5 = md5(data)

    # Do not create or truncate the output until every base, anchor, and
    # semantic check has passed. Replace atomically to avoid partial writes.
    try:
        args.output_html.parent.mkdir(parents=True, exist_ok=True)
        temp = args.output_html.with_name(args.output_html.name + ".tmp")
        temp.write_bytes(data)
        temp.replace(args.output_html)
    except OSError as exc:
        refuse(f"could not write verified output: {exc}", 7)

    print(f"PATCH: {PATCH_NAME}")
    print(f"BASE MD5: {base_md5}")
    print(f"BASE BYTES: {base_bytes}")
    print(f"OUTPUT MD5: {output_md5}")
    print("SEMANTIC ASSERTIONS PASSED:")
    for name in passed:
        print(f"- {name}")
    print(f"GUARD/CALLER REVIEW: {CALLER_GUARD_REVIEW}")
    print(f"OUTPUT FILE: {args.output_html}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
