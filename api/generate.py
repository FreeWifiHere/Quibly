"""Vercel function for generating a Quibly study game."""

import json
from http.server import BaseHTTPRequestHandler

from openai_request import OpenAIRequestError, generate_study_game


def _send_json(request, data, status=200):
    body = json.dumps(data).encode("utf-8")
    request.send_response(status)
    request.send_header("Content-Type", "application/json; charset=utf-8")
    request.send_header("Content-Length", str(len(body)))
    request.send_header("Cache-Control", "no-store")
    request.end_headers()
    request.wfile.write(body)


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length > 25000:
                _send_json(self, {"error": "Please keep your notes under 25,000 characters."}, 413)
                return
            payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
            notes = str(payload.get("notes", "")).strip()
            goal = str(payload.get("goal", "")).strip()
            game_style = str(payload.get("gameStyle", "Quick quiz")).strip()
            if len(notes) < 12:
                _send_json(self, {"error": "Add a few lines of notes first so Quibly can build a game."}, 400)
                return
            _send_json(self, {"game": generate_study_game(notes, goal, game_style)})
        except (ValueError, json.JSONDecodeError):
            _send_json(self, {"error": "That request was not formatted correctly. Please try again."}, 400)
        except OpenAIRequestError:
            _send_json(self, {"error": "Quibly could not make the game. Please check the server key settings and try again."}, 502)
        except Exception:
            _send_json(self, {"error": "Quibly hit a small problem. Please check the server key settings and try again."}, 500)

    def log_message(self, format_string, *args):
        return
