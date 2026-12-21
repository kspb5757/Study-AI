"""List Gemini models visible through Vertex AI."""
import os, sys
project = os.getenv("VERTEXAI_PROJECT", "").strip(); location = os.getenv("VERTEXAI_LOCATION", "global").strip() or "global"
if not project:
    print("Vertex AI disabled: set VERTEXAI_PROJECT to list models."); raise SystemExit(0)
try:
    from google import genai
except ImportError:
    print("Install google-genai first: pip install google-genai", file=sys.stderr); raise SystemExit(1)
for model in genai.Client(vertexai=True, project=project, location=location).models.list(): print(getattr(model, "name", model))
