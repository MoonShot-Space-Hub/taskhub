"""Test environment, set before any app module is imported (settings are read once at import)."""
import os

os.environ["AUTH_DISABLED"] = "false"
os.environ["ADMIN_EMAILS"] = "team@example.com"
os.environ["DATABASE_URL"] = ""
os.environ["ANTHROPIC_API_KEY"] = ""          # tests never call the real API
