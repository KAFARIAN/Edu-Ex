import os
import tempfile
from pathlib import Path

# Runs before any test imports the app, so tests never touch the demo database.
os.environ["EXCHANGE_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
