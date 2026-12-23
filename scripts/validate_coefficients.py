#!/usr/bin/env python3
"""Run the coefficient validator stored with the coefficient data package."""

from pathlib import Path
import runpy
import sys

SCRIPT = Path(__file__).resolve().parent.parent / "data/coefficients/scripts/validate_coefficients.py"
sys.argv[0] = str(SCRIPT)
runpy.run_path(str(SCRIPT), run_name="__main__")
