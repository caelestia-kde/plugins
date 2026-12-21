"""Bounded, validated persistence for ``caelestia-assist watch`` history."""
from __future__ import annotations

import json
import math
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

MAX_SAMPLES = 96


def default_history_path() -> Path:
    base = os.environ.get("XDG_STATE_HOME") or str(Path.home() / ".local" / "state")
    return Path(base) / "caelestia-assistant" / "watch-history.json"


def finite_number(value: Any) -> Optional[float]:
    """Convert JSON numeric values, rejecting booleans, NaN and infinity."""
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None


@dataclass(frozen=True)
class HistoryLoad:
    """A clean/dirty load result with preserved diagnostics."""

    samples: List[Dict[str, Any]]
    errors: List[Dict[str, str]]
    clean: bool


class History:
    """Bounded, validated samples: epoch seconds, battery %, charging, millidegrees C."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = Path(path) if path else default_history_path()
        self.invalid_reasons: List[Dict[str, str]] = []
        self._last_load: Optional[HistoryLoad] = None

    def read(self) -> HistoryLoad:
        errors: List[Dict[str, str]] = []
        try:
            raw = self.path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return HistoryLoad([], [], True)
        except OSError as exc:
            errors.append({"source": "history", "reason": f"history could not be read: {exc}"})
            return HistoryLoad([], errors, False)

        try:
            data = json.loads(raw)
        except (TypeError, ValueError) as exc:
            errors.append({"source": "history", "reason": f"history JSON is invalid: {exc}"})
            return HistoryLoad([], errors, False)

        if not isinstance(data, dict) or not isinstance(data.get("samples"), list):
            errors.append({"source": "history",
                           "reason": "history must contain a samples list; no samples were used"})
            return HistoryLoad([], errors, False)

        samples: List[Dict[str, Any]] = []
        for index, row in enumerate(data["samples"]):
            number = index + 1
            if not isinstance(row, dict):
                errors.append({"source": "history",
                               "reason": f"sample {number} is not an object and was ignored"})
                continue
            timestamp = finite_number(row.get("t"))
            if timestamp is None or timestamp <= 0:
                errors.append({"source": "history",
                               "reason": f"sample {number} has an invalid timestamp and was ignored"})
                continue
            battery = row.get("bat")
            if battery is not None:
                battery = finite_number(battery)
                if battery is None or not 0 <= battery <= 100:
                    errors.append({"source": "battery",
                                   "reason": f"sample {number} has an invalid battery percentage and was ignored"})
                    battery = None
            charging = row.get("chg", False)
            if not isinstance(charging, bool):
                if isinstance(charging, int) and charging in (0, 1):
                    charging = bool(charging)
                else:
                    if row.get("bat") is not None:
                        errors.append({"source": "battery",
                                       "reason": f"sample {number} has an invalid charging flag and was ignored"})
                        battery = None
                    charging = False
            temperature = row.get("temp")
            if temperature is not None:
                temperature = finite_number(temperature)
                if temperature is None:
                    errors.append({"source": "thermal",
                                   "reason": f"sample {number} has an invalid temperature and was ignored"})
                    temperature = None
            samples.append({"t": timestamp, "bat": battery, "chg": charging, "temp": temperature})
        return HistoryLoad(samples, errors, not errors)

    def load(self) -> List[Dict[str, Any]]:
        result = self.read()
        self._last_load = result
        self.invalid_reasons = list(result.errors)
        return list(result.samples)

    def append(self, sample: Dict[str, Any]) -> Optional[str]:
        """Atomically append one sample.

        Returns None on a clean save, otherwise a message for the report
        (a timer must not crash). A file that did not load cleanly is kept
        under a new name first, so rewriting never destroys what was in it.
        """
        loaded = self.read()
        tmp = self.path.with_name(self.path.name + ".tmp")
        notice: Optional[str] = None
        backup: Optional[Path] = None
        try:
            rows = (loaded.samples + [sample])[-MAX_SAMPLES:]
            if not loaded.clean and self.path.is_file():
                backup = self.path.with_name(
                    f"{self.path.name}.corrupt-{time.time_ns()}")
                os.replace(self.path, backup)
                notice = (f"the previous history had unreadable entries; "
                          f"it was kept as {backup}")
            self.path.parent.mkdir(parents=True, exist_ok=True)
            payload = json.dumps({"samples": rows}, allow_nan=False)
            tmp.write_text(payload, encoding="utf-8")
            os.replace(tmp, self.path)
            self._last_load = HistoryLoad(rows, loaded.errors, loaded.clean)
            self.invalid_reasons = list(loaded.errors)
        except (OSError, TypeError, ValueError) as exc:
            if backup is not None and backup.exists() and not self.path.exists():
                try:
                    os.replace(backup, self.path)
                except OSError:
                    pass
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            return f"history sample was not saved: {exc}" + (
                f" ({notice})" if notice else "")
        return notice
