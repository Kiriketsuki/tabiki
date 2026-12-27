"""Summarize recorded browser samples. Run from any working directory."""
from pathlib import Path
import json
from statistics import median, quantiles

directory = Path(__file__).parent
lines = ["# Browser measurements", "", "Values are median [25th, 75th percentile]. The word none means the observed element had no detectable change. Raw JSON files retain individual trials.", ""]
for viewport in ("desktop", "phone"):
    lines.extend([f"## {viewport.title()}", "", "| Interaction | Variant | Observed / runs | First (ms) | Settled (ms) | Frames/s | Shift |", "| --- | --- | ---: | ---: | ---: | ---: | ---: |"])
    for suite in ("", "-detail", "-pointer"):
        phases = {}
        for phase in ("before", "after", "reduced"):
            path = directory / f"{phase}{suite}-{viewport}.json"
            phases[phase] = json.loads(path.read_text())
        for action in dict.fromkeys(row["action"] for row in phases["after"]):
            for phase, rows in phases.items():
                selected = [row for row in rows if row["action"] == action]
                observed = [row for row in selected if row["first"] is not None]
                values = []
                for key in ("first", "settled", "fps", "shift"):
                    numbers = [row[key] for row in (observed if key in ("first", "settled") else selected)]
                    if not numbers:
                        values.append("none")
                        continue
                    digits = 4 if key == "shift" else 1
                    result = f"{median(numbers):.{digits}f}"
                    if len(numbers) > 1:
                        q1, _, q3 = quantiles(numbers, method="inclusive")
                        result += f" [{q1:.{digits}f}, {q3:.{digits}f}]"
                    values.append(result)
                lines.append("| " + " | ".join([action, phase, f"{len(observed)}/{len(selected)}", *values]) + " |")
    lines.append("")
(directory / "measurements.md").write_text("\n".join(lines), encoding="utf-8")
