#!/usr/bin/env python3
"""Shared CLI adapter around the upstream rembg Python package.

This file intentionally contains orchestration and I/O validation only.
Background-removal inference is provided by upstream rembg.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from rembg import new_session, remove

SUPPORTED_MODELS = {
    "u2net",
    "u2netp",
    "u2net_human_seg",
    "isnet-general-use",
    "birefnet-general",
    "birefnet-general-lite",
    "birefnet-portrait",
}


def process_image(source: Path, destination: Path, model: str = "u2net") -> dict:
    if model not in SUPPORTED_MODELS:
        raise ValueError(f"Unsupported rembg model: {model}")
    if not source.is_file():
        raise FileNotFoundError(f"Input image does not exist: {source}")
    if source.resolve() == destination.resolve():
        raise ValueError("Input and output paths must be different")

    destination.parent.mkdir(parents=True, exist_ok=True)
    session = new_session(model)
    result = remove(source.read_bytes(), session=session)
    if not result:
        raise RuntimeError("rembg returned an empty image")
    destination.write_bytes(result)
    return {
        "status": "success",
        "engine": "rembg",
        "model": model,
        "input": str(source),
        "output": str(destination),
        "output_bytes": len(result),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove an image background using upstream rembg.")
    parser.add_argument("input", type=Path, help="Source image path")
    parser.add_argument("output", type=Path, help="Destination image path (prefer .png for transparency)")
    parser.add_argument("--model", default="u2net", choices=sorted(SUPPORTED_MODELS))
    args = parser.parse_args()
    try:
        print(json.dumps(process_image(args.input, args.output, args.model)))
        return 0
    except Exception as exc:  # CLI boundary: report a machine-readable failure to callers.
        print(json.dumps({"status": "error", "error": str(exc)}), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
