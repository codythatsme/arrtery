"""Messages, each in the shape its receiver wants. The addresses of their documentation are in tools/world/hook.py."""
import unittest

from case import WorldCase


class Hook(WorldCase):
    def test_anything_goes_anywhere_else(self):
        self.assertEqual(self.ask("/hook/anything", {"a": 1}).status, 200)
        self.assertEqual(self.control("requests?service=hook")[-1]["body"], '{"a": 1}')

    def test_discord(self):
        self.assertEqual(self.ask("/hook/discord/1/t", {}).json["code"], 50006)
        self.assertEqual(self.ask("/hook/discord/1/t", {"content": "hello"}).status, 204)
        self.assertEqual(self.ask("/hook/discord/1/t?wait=true", {"embeds": [{"title": "x" * 256}]}).status, 200)
        self.assertEqual(self.ask("/hook/discord/1/t", {"embeds": [{"title": "x" * 257}]}).status, 400)

    def test_slack(self):
        self.assertEqual((self.ask("/hook/slack/T/B/x", {"text": "hello"}).text, self.ask("/hook/slack/T/B/x", {}).status), ("ok", 400))

    def test_ntfy_wants_json_at_the_root_with_a_topic_in_it(self):
        self.assertEqual(self.ask("/hook/ntfy", {"topic": "films", "message": "hello"}).json["message"], "hello")
        self.assertEqual(self.ask("/hook/ntfy", {"message": "hello"}).status, 400)
        self.assertEqual(self.ask("/hook/ntfy/films", {"topic": "films", "message": "hello"}).json["message"], '{"topic": "films", "message": "hello"}')     # taken for text
        self.assertEqual(self.ask("/hook/ntfy", {"topic": "films"}, Authorization="Bearer no").status, 401)

    def test_gotify_wants_its_key_and_a_message(self):
        self.assertEqual(self.ask("/hook/gotify/message", {"message": "hello"}).status, 401)
        self.assertEqual(self.ask("/hook/gotify/message", {"message": "hello"}, X_Gotify_Key="pretend-gotify-key").json["message"], "hello")
        self.assertEqual(self.ask("/hook/gotify/message", {"title": "hello"}, X_Gotify_Key="pretend-gotify-key").status, 400)
        self.assertEqual(self.ask("/hook/gotify", {"message": "hello"}, X_Gotify_Key="pretend-gotify-key").status, 404)


del WorldCase


if __name__ == "__main__":
    unittest.main()
