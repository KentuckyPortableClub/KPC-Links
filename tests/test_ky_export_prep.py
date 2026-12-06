#!/usr/bin/env python3
"""Prep check: Kentucky website-export outlines and the guest gate. One line."""
import subprocess, sys
from pathlib import Path
r = subprocess.run(['node', str(Path(__file__).with_name('ky_export_prep.js'))], capture_output=True, text=True)
sys.stdout.write(r.stdout)
if r.returncode:
    sys.stderr.write(r.stderr)
sys.exit(r.returncode)
