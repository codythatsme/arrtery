"""Where messages arrive. Takes anything, and four addresses are as particular as the real ones:

/hook/discord/…          https://docs.discord.com/developers/resources/webhook#execute-webhook
/hook/slack/…            https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
/hook/ntfy               https://docs.ntfy.sh/publish/#publish-as-json: JSON goes to the root, and names its topic
/hook/gotify/message     https://gotify.net/docs/pushmsg

Read what came with GET /world/requests?service=hook.
"""
from .serve import Reply, as_json

GOTIFY_KEY = "pretend-gotify-key"
NTFY_KEY = "pretend-ntfy-key"


class Hook:
    def answer(self, r, refuse):
        first, _, rest = r.path.strip("/").partition("/")
        play = {"discord": self.discord, "slack": self.slack, "ntfy": self.ntfy, "gotify": self.gotify}.get(first)
        if play:
            if r.method != "POST":      # somebody was sent here by a redirect, and lost the message on the way
                return Reply(200, "<!doctype html><title>Welcome</title>", "text/html")
            said = r.json()
            return play(r, rest, said if isinstance(said, dict) else {}, refuse)
        return Reply(403, "no") if refuse else Reply(200, "ok\n")

    def discord(self, r, rest, said, refuse):
        if refuse:
            return as_json({"message": "Invalid Webhook Token", "code": 50027}, 401)
        embeds = said.get("embeds") or []
        if not said.get("content") and not embeds:
            return as_json({"message": "Cannot send an empty message", "code": 50006}, 400)
        if len(said.get("content") or "") > 2000 or any(len(e.get("title", "")) > 256 or len(e.get("description", "")) > 4096 for e in embeds) or r.header("Content-Type") != "application/json":
            return as_json({"message": "Invalid Form Body", "code": 50035, "errors": {}}, 400)
        return as_json({"id": "1200000000000000001", "type": 0, "content": said.get("content", ""), "embeds": embeds}) if r.arg("wait") == "true" else Reply(204)

    def slack(self, r, rest, said, refuse):
        if refuse:
            return Reply(403, "invalid_token")
        return Reply(200, "ok") if said.get("text") else Reply(400, "no_text")

    def ntfy(self, r, rest, said, refuse):
        if refuse or r.header("Authorization") not in ("", "Bearer " + NTFY_KEY):
            return as_json({"code": 40101, "http": 401, "error": "unauthorized", "link": "https://ntfy.sh/docs/publish/#authentication"}, 401)
        topic, text = (rest, r.body.decode("utf-8", "replace")) if rest else (said.get("topic"), said.get("message"))
        if not topic:
            return as_json({"code": 40009, "http": 400, "error": "invalid request: topic invalid"}, 400)
        return as_json({"id": "sPs71M8A2T", "time": 1798135200, "expires": 1798178400, "event": "message", "topic": topic, "message": text or "triggered"})

    def gotify(self, r, rest, said, refuse):
        if rest != "message":
            return as_json({"error": "Not Found", "errorCode": 404, "errorDescription": "page not found"}, 404)
        if refuse or (r.header("X-Gotify-Key") or r.arg("token")) != GOTIFY_KEY:
            return as_json({"error": "Unauthorized", "errorCode": 401, "errorDescription": "you need to provide a valid access token or user credentials to access this api"}, 401)
        if not said.get("message"):
            return as_json({"error": "Bad Request", "errorCode": 400, "errorDescription": "Field 'message' is required"}, 400)
        return as_json({"id": 25, "appid": 5, "message": said["message"], "title": said.get("title", ""), "priority": said.get("priority", 0), "date": "2026-12-24T18:00:00Z"})
