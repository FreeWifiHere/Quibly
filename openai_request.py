"""The one small module that sends Quibly's study-game request to OpenAI."""

import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


PROJECT_DIR = Path(__file__).resolve().parent


class OpenAIRequestError(Exception):
    """Raised when the local app cannot get a usable AI response."""


def _read_local_env_value(name):
    env_path = PROJECT_DIR / ".env"
    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError as error:
        raise OpenAIRequestError("The local key file is missing.") from error

    for line in lines:
        if line.startswith(f"{name}="):
            value = line.split("=", 1)[1].strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
                value = value[1:-1]
            return value or None
    return None


def _read_local_api_key():
    value = _read_local_env_value("OPENAI_API_KEY")
    if value and value != "paste-your-key-here":
        return value
    raise OpenAIRequestError("The local key file does not contain a usable key.")


def _key_from_response(body):
    """Accept a plain-text key or common JSON key response shapes."""
    try:
        data = json.loads(body)
    except json.JSONDecodeError:
        value = body.strip()
        return value or None

    if isinstance(data, str):
        return data.strip() or None
    if not isinstance(data, dict):
        return None

    for name in ("key", "api_key", "apiKey", "OPENAI_API_KEY", "value"):
        value = data.get(name)
        if isinstance(value, str) and value.strip():
            return value.strip()

    for name in ("data", "result"):
        nested = data.get(name)
        if isinstance(nested, dict):
            value = _key_from_response(json.dumps(nested))
            if value:
                return value
    return None


def getKey():
    """Get the AI key without ever sending it to the browser.

    A server-side OPENAI_API_KEY is the simplest Vercel setup. The optional
    KEYGEN_URL/KEYGEN_TOKEN flow remains supported for deployments that use a
    separate key server. Local development keeps using the ignored .env file.
    """
    direct_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if direct_key and direct_key != "paste-your-key-here":
        return direct_key

    keygen_url = os.environ.get("KEYGEN_URL", "").strip()
    keygen_token = os.environ.get("KEYGEN_TOKEN", "").strip()

    if keygen_url or keygen_token or os.environ.get("VERCEL"):
        if not keygen_url or not keygen_token:
            raise OpenAIRequestError("KEYGEN_URL and KEYGEN_TOKEN must both be set on Vercel.")
        request = Request(
            keygen_url,
            headers={
                "Authorization": f"Bearer {keygen_token}",
                "Accept": "application/json, text/plain;q=0.9",
            },
            method="GET",
        )
        try:
            with urlopen(request, timeout=15) as response:
                key = _key_from_response(response.read().decode("utf-8"))
        except (HTTPError, URLError, TimeoutError, UnicodeDecodeError, OSError) as error:
            raise OpenAIRequestError("The server could not retrieve the AI key.") from error
        if not key:
            raise OpenAIRequestError("The key server returned an empty AI key.")
        return key

    return _read_local_api_key()


def _read_model_name():
    notes = (PROJECT_DIR / "NOTES.md").read_text(encoding="utf-8")
    model_names = re.findall(r"gpt-[A-Za-z0-9.-]+", notes)
    for model_name in model_names:
        if "luna" in model_name.lower():
            return model_name.rstrip(".,:;)")
    raise OpenAIRequestError("The model name is missing from NOTES.md.")


def _read_brief():
    try:
        return (PROJECT_DIR / "BRIEF.md").read_text(encoding="utf-8")
    except OSError as error:
        raise OpenAIRequestError("The project brief is missing.") from error


def _extract_text(response_data):
    if response_data.get("output_text"):
        return response_data["output_text"].strip()

    text_parts = []
    for item in response_data.get("output", []):
        for content in item.get("content", []):
            if content.get("type") == "output_text" and content.get("text"):
                text_parts.append(content["text"])
    return "\n".join(text_parts).strip()


def _clean_json_text(text):
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _parse_game(text):
    cleaned = _clean_json_text(text)
    try:
        game = json.loads(cleaned)
    except json.JSONDecodeError:
        return {"title": "Your study game", "tagline": "A quick round made from your notes.", "questions": [], "raw": text}

    if not isinstance(game, dict):
        return {"title": "Your study game", "tagline": "A quick round made from your notes.", "questions": [], "raw": text}
    game.setdefault("title", "Your study game")
    game.setdefault("tagline", "A quick round made from your notes.")
    game.setdefault("questions", [])
    return game


def generate_study_game(notes, goal, game_style):
    api_key = getKey()
    model_name = _read_model_name()
    brief = _read_brief()
    prompt = f"""Make one short, safe study game from the student's notes below.

Student goal: {goal or 'Review the notes'}
Game style: {game_style or 'Quick quiz'}

Notes:
{notes}

Return ONLY valid JSON with this shape:
{{
  "title": "short game title",
  "tagline": "one fun sentence",
  "questions": [
    {{
      "question": "a clear question based on the notes",
      "options": ["three short answer choices"],
      "answer": "exactly one option",
      "explanation": "one short explanation",
      "challenge": "a small bonus challenge or memory trick"
    }}
  ]
}}

Make 4 questions. Use the notes as the main source of truth. If a fact needs checking, use a trusted educational source, and do not invent details. Keep the language friendly for grades 6–8. Do not include personal data, harmful content, or anything unrelated to studying."""

    request_body = {
        "model": model_name,
        "instructions": brief,
        "input": prompt,
        "tools": [{"type": "web_search"}],
        "max_output_tokens": 1400,
    }
    request = Request(
        "https://api.openai.com/v1/responses",
        data=json.dumps(request_body).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=60) as response:
            response_data = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError) as error:
        raise OpenAIRequestError("OpenAI could not answer the request.") from error

    text = _extract_text(response_data)
    if not text:
        raise OpenAIRequestError("OpenAI returned an empty answer.")
    return _parse_game(text)
