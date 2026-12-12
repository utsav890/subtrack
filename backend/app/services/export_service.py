import csv
import io
from typing import Any

FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def escape_csv_cell(value: Any) -> str:
    """Neutralize spreadsheet formula injection by prefixing dangerous leading characters."""
    if value is None:
        return ""
    text = str(value)
    if text and (text[0] in FORMULA_PREFIXES or text.lstrip().startswith(FORMULA_PREFIXES)):
        return f"'{text}"
    return text


def build_safe_csv(headers: list[str], rows: list[list[Any]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow([escape_csv_cell(h) for h in headers])
    for row in rows:
        writer.writerow([escape_csv_cell(cell) for cell in row])
    return buf.getvalue()
