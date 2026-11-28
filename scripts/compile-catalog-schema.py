"""Compile the research catalogue schema into panproto's schema representation."""

import argparse
import json
from pathlib import Path

from panproto import parse_schema_document

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "schemas" / "research-catalog.schema.json"
TARGET = ROOT / "public" / "research-catalog.panproto.json"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    schema = parse_schema_document("json-schema", SOURCE.read_text())
    result = json.dumps(json.loads(schema.to_json()), indent=2, sort_keys=True) + "\n"
    if args.check:
        if TARGET.read_text() != result:
            parser.exit(1, "The panproto schema graph needs to be regenerated.\n")
    else:
        TARGET.write_text(result)


if __name__ == "__main__":
    main()
