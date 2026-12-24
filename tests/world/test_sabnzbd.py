import os
import struct
import unittest
import urllib.parse

from case import WorldCase

KEY = "pretend-sabnzbd-key"


class Sabnzbd(WorldCase):
    def setUp(self):
        self.control("sab", paused=False, full=False, seconds=20, gap=1.5, pause_on_pwrar=1, no_dupes=0)

    def tearDown(self):
        self.api(mode="queue", name="delete", value="all")
        self.api(mode="history", name="delete", value="all", archive=0)
        self.control("posts", all=1, trouble="fine", password="")

    def api(self, **q):
        a = self.ask(self.query("/sabnzbd/api", output="json", apikey=KEY, **q))
        self.assertEqual(a.status, 200, a.text)
        return a.json

    def post_named(self, words):
        return self.control("posts?" + urllib.parse.urlencode({"words": words}))[0]

    def nzb(self, words):
        post = self.world.post(self.post_named(words)["id"])
        return post, post.nzb()

    def add(self, words, name="", **fields):
        """The way a downloader's web page does it: multipart, with the fields in the form."""
        post, nzb = self.nzb(words)
        fields = dict({"mode": "addfile", "output": "json", "apikey": KEY, "nzbname": name, "cat": "movies"}, **fields)
        body = b"".join('--edge\r\nContent-Disposition: form-data; name="{}"\r\n\r\n{}\r\n'.format(k, v).encode() for k, v in fields.items())
        body += '--edge\r\nContent-Disposition: form-data; name="name"; filename="{}.nzb"\r\nContent-Type: application/x-nzb\r\n\r\n'.format(post.name).encode() + nzb + b"\r\n--edge--\r\n"
        out = self.ask("/sabnzbd/api", body, Content_Type="multipart/form-data; boundary=edge").json
        self.assertTrue(out["status"], out)
        return out["nzo_ids"][0]

    def queue(self, **q):
        return self.api(mode="queue", **q)["queue"]

    def history(self, **q):
        return self.api(mode="history", **q)["history"]["slots"]

    def test_version_needs_no_key_and_a_wrong_key_is_plain_text(self):
        self.assertRegex(self.ask("/sabnzbd/api?mode=version&output=json").json["version"], r"^\d+\.\d+\.\d+$")
        for q, said in (("", "API Key Required"), ("&apikey=no", "API Key Incorrect")):
            a = self.ask("/sabnzbd/api?mode=queue&output=json" + q)
            self.assertEqual((a.status, a.text), (403, said))

    def test_an_empty_queue(self):
        q = self.queue()
        self.assertEqual((q["status"], q["slots"], q["noofslots"], q["paused"]), ("Idle", [], 0, False))
        self.assertIsInstance(q["diskspace1"], str)

    def test_what_arrives_is_as_large_as_the_post_says_and_takes_no_room(self):
        """What reads a file believes its size, its picture and its running time."""
        self.add("copperwing 1080p web-dl", name="Big [a1-9]")
        self.later(40)
        folder = self.history()[0]["storage"]
        name = next(n for n in os.listdir(folder) if n.endswith(".mkv"))
        about, post = os.stat(os.path.join(folder, name)), self.world.post(self.post_named("copperwing 1080p web-dl")["id"])
        self.assertEqual(about.st_size, post.bytes)
        self.assertLess(about.st_blocks * 512, 2_000_000)
        with open(os.path.join(folder, name), "rb") as f:
            head = f.read(65536)
            f.seek(-65536, 2)
            tail = f.read()
        total = about.st_size + sum(struct.unpack("<8192Q", head)) + sum(struct.unpack("<8192Q", tail))
        self.assertIn("{:016x}".format(total % 2 ** 64), self.world.hashes(post))
        self.assertTrue(self.world.hash(post) in self.world.hashes(post) and len(set(self.world.hashes(post))) == 2)

    def test_a_job_from_start_to_finish(self):
        job = self.add("copperwing 1080p web-dl", name="Copperwing (2025) [a1-7]")
        slot = self.queue()["slots"][0]
        self.assertEqual((slot["nzo_id"], slot["filename"], slot["status"], slot["percentage"], slot["cat"]), (job, "Copperwing (2025) [a1-7]", "Downloading", "0", "movies"))
        self.assertIsInstance(slot["mb"], str)
        self.later(10)
        q = self.queue()
        self.assertEqual(q["slots"][0]["percentage"], "50")
        self.assertEqual(q["slots"][0]["timeleft"], "0:00:10")
        self.assertGreater(float(q["kbpersec"]), 1000)
        self.later(10.5)        # the last byte is in, and for a moment it is nowhere
        self.assertEqual((self.queue()["slots"], self.history()), ([], []))
        seen = []
        for _ in range(12):
            self.later(0.5)
            for h in self.history():
                if h["status"] not in seen:
                    seen.append(h["status"])
        self.assertEqual(seen, ["Queued", "Verifying", "Extracting", "Moving", "Completed"])
        h = self.history()[0]
        self.assertEqual((h["nzo_id"], h["name"], h["category"], h["fail_message"], h["loaded"]), (job, "Copperwing (2025) [a1-7]", "movies", "", False))
        self.assertIsInstance(h["bytes"], int)
        self.assertEqual(h["storage"], os.path.join(self.home, "downloads", "complete", "movies", "Copperwing (2025) [a1-7]"))
        files = sorted(os.listdir(h["storage"]))
        self.assertEqual(files, ["Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv", "copperwing.2025.1080p.web-dl.ddp5.1.h.264-harbr.nfo"])
        with open(os.path.join(h["storage"], files[0]), "rb") as f:
            self.assertEqual(f.read(4), b"\x1a\x45\xdf\xa3")

    def test_the_folder_says_unpack_until_it_is_whole(self):
        self.add("copperwing 720p", name="Half")
        self.later(20 + 1.5 + 1.8)
        there = os.path.join(self.home, "downloads", "complete", "movies")
        self.assertIn("_UNPACK_Half", os.listdir(there))
        self.assertNotIn("Half", os.listdir(there))
        self.later(5)
        self.assertIn("Half", os.listdir(there))

    def test_a_second_job_of_one_name_gets_another_folder(self):
        for _ in range(2):
            self.add("copperwing 720p", name="Twice")
        self.later(60)
        self.assertEqual({os.path.basename(h["storage"]) for h in self.history()}, {"Twice", "Twice.1"})

    def test_ways_to_fail(self):
        for trouble, said in (("dead", "Aborted, cannot be completed - https://sabnzbd.org/not-complete"), ("damaged", "Repair failed, not enough repair blocks (212 short)")):
            with self.subTest(trouble):
                self.control("posts", words="copperwing 720p", trouble=trouble)
                job = self.add("copperwing 720p", name="Bad " + trouble)
                self.later(60)
                h = self.history(nzo_ids=job)[0]
                self.assertEqual((h["status"], h["fail_message"]), ("Failed", said))
                self.assertEqual(os.path.basename(h["storage"]), "_FAILED_Bad " + trouble)

    def test_a_password_pauses_the_job_until_somebody_knows_it(self):
        self.control("posts", words="copperwing 720p", trouble="locked", password="sesame")
        job = self.add("copperwing 720p", name="Locked")
        self.later(60)
        slot = self.queue()["slots"][0]
        self.assertEqual((slot["status"], slot["labels"]), ("Paused", ["ENCRYPTED"]))
        self.assertTrue(self.api(mode="queue", name="rename", value=job, value2="Locked", value3="sesame")["status"])
        self.api(mode="queue", name="resume", value=job)
        self.later(60)
        self.assertEqual(self.history()[0]["status"], "Completed")

    def test_a_wrong_password_fails_when_it_does_not_pause_and_retry_can_mend_it(self):
        self.control("sab", pause_on_pwrar=0)
        self.control("posts", words="copperwing 720p", trouble="locked", password="sesame")
        job = self.add("copperwing 720p", name="Locked too", password="wrong")
        self.later(60)
        self.assertEqual(self.history()[0]["fail_message"], "Unpacking failed, archive requires a password")
        self.assertEqual(self.api(mode="retry", value=job, password="sesame")["nzo_id"], job)
        self.later(60)
        self.assertEqual([(h["nzo_id"], h["status"]) for h in self.history()], [(job, "Completed")])

    def test_a_full_disk_pauses_everything_and_blames_no_post(self):
        self.add("copperwing 720p")
        self.later(5)
        self.control("sab", full=True)
        self.later(3600)
        q = self.queue()
        self.assertEqual((q["paused"], q["status"], q["diskspace1"], q["slots"][0]["percentage"]), (True, "Paused", "0.00", "25"))
        self.assertIn("Disk full", self.api(mode="warnings")["warnings"][-1]["text"])
        self.api(mode="resume")
        self.assertTrue(self.queue()["paused"])
        self.control("sab", full=False, paused=False)
        self.later(60)
        self.assertEqual(self.history()[0]["status"], "Completed")

    def test_more_urgent_goes_first_and_force_ignores_a_pause(self):
        self.add("copperwing 720p", name="low", priority=-1)
        self.add("copperwing 720p", name="normal", priority=0)
        self.add("copperwing 720p", name="high", priority=1)
        self.assertEqual([s["filename"] for s in self.queue()["slots"]], ["high", "normal", "low"])
        self.api(mode="pause")
        self.add("copperwing 720p", name="force", priority=2)
        self.later(60)
        self.assertEqual([h["name"] for h in self.history()], ["force"])
        self.assertEqual(len(self.queue()["slots"]), 3)

    def test_an_address_that_leads_nowhere_becomes_a_failed_job(self):
        good = self.api(mode="addurl", name="{}/newznab/api?t=get&id={}&apikey=x".format(self.world.base, self.world.services["newznab"].guid(self.world.post(self.post_named("copperwing 720p")["id"]))), cat="movies")
        self.assertIn("Trying to fetch NZB", self.queue()["slots"][0]["filename"])
        bad = self.api(mode="addurl", name="http://nowhere.example/x.nzb")
        self.assertTrue(bad["status"])
        self.later(60)
        self.assertEqual({h["nzo_id"]: h["status"] for h in self.history()}, {good["nzo_ids"][0]: "Completed", bad["nzo_ids"][0]: "Failed"})

    def test_rubbish_is_not_added(self):
        body = b'--edge\r\nContent-Disposition: form-data; name="name"; filename="x.nzb"\r\n\r\n<html>\r\n--edge--\r\n'
        self.assertEqual(self.ask("/sabnzbd/api?mode=addfile&output=json&apikey=" + KEY, body, Content_Type="multipart/form-data; boundary=edge").json, {"status": False, "nzo_ids": []})

    def test_deleting_from_the_history_keeps_the_files(self):
        job = self.add("copperwing 720p", name="Kept")
        self.later(60)
        where = self.history()[0]["storage"]
        self.api(mode="history", name="delete", value=job, del_files=1)
        self.assertEqual(self.history(), [])
        self.assertTrue(os.path.isdir(where))
        self.assertEqual([h["nzo_id"] for h in self.history(archive=1)], [job])

    def test_cleaning_up_by_words_touches_nothing_else(self):
        mine, theirs = self.add("copperwing 720p", name="Mine"), self.add("copperwing 720p", name="Theirs")
        queue = lambda: [s["nzo_id"] for s in self.api(mode="queue")["queue"]["slots"]]
        self.assertEqual(self.api(mode="queue", name="purge", search="zzzz")["nzo_ids"], [])
        self.assertEqual(queue(), [mine, theirs])
        self.assertEqual(self.api(mode="queue", name="purge", search="mine")["nzo_ids"], [mine])
        self.assertEqual(queue(), [theirs])
        self.add("copperwing 720p", name="Mine")
        self.later(120)
        past = lambda: sorted(h["name"] for h in self.history())
        self.assertEqual(past(), ["Mine", "Theirs"])
        for value in ("all", "completed"):
            self.api(mode="history", name="delete", value=value, search="zzzz")
        self.api(mode="history", name="delete", value="failed")
        self.assertEqual(past(), ["Mine", "Theirs"])
        self.api(mode="history", name="delete", value="all", search="mine")
        self.assertEqual(past(), ["Theirs"])

    def test_what_this_world_does_not_know_is_said(self):
        a = self.api(mode="queue", name="delete", value="all", search="mine")
        self.assertEqual(a, {"status": False, "error": "not implemented in this world: search"})

    def test_settings_a_client_checks(self):
        config = self.api(mode="get_config")["config"]
        self.assertEqual([c["name"] for c in config["categories"]], ["*", "movies", "tv"])
        self.assertEqual(config["misc"]["complete_dir"], os.path.join(self.home, "downloads", "complete"))
        self.assertEqual(self.api(mode="fullstatus", skip_dashboard=1)["status"]["completedir"], config["misc"]["complete_dir"])
        self.control("sab", downloads_as="/data")
        try:
            self.assertEqual(self.api(mode="fullstatus", skip_dashboard=1)["status"]["completedir"], "/data/complete")
        finally:
            self.control("sab", downloads_as=None)

    def test_an_unchanged_history_can_be_skipped(self):
        at = self.api(mode="history")["history"]["last_history_update"]
        self.assertEqual(self.api(mode="history", last_history_update=at), {"history": False})
        self.add("copperwing 720p")
        self.later(60)
        self.assertTrue(self.api(mode="history", last_history_update=at)["history"])

    def test_a_season_pack_holds_every_episode_and_scrambled_names_are_put_right(self):
        self.add("kettle.and.co.s02.1080p.web-dl", cat="tv")
        self.add("slow thunder 2013 mossy", name="Slow Thunder")
        self.later(80)
        pack, film = (next(h for h in self.history() if h["category"] == c) for c in ("tv", "movies"))
        self.assertEqual(sum(f.endswith(".mkv") for f in os.listdir(pack["storage"])), 8)
        self.assertEqual(os.listdir(film["storage"]), ["Slow Thunder.mkv"])

    def test_every_password_in_the_head_of_an_nzb_is_tried(self):
        self.control("posts", words="copperwing 720p", trouble="locked", password="open & shut")
        post, plain = self.nzb("copperwing 720p")
        post.nzb = lambda: plain.replace(b"<head>", b'<head><meta type="password">wrong</meta><meta type="password">open &amp; shut</meta>')
        self.addCleanup(lambda: post.__dict__.pop("nzb"))
        self.add("copperwing 720p", name="Opens")
        self.later(60)
        self.assertEqual([(h["name"], h["status"]) for h in self.history()], [("Opens", "Completed")])

    def test_a_category_is_made_unless_the_settings_are_locked(self):
        self.control("sab", locked=1)
        self.assertEqual(self.api(mode="set_config", section="categories", name="new", dir="new")["error"], "Configuration locked")
        self.control("sab", locked=0)
        self.assertEqual(self.api(mode="set_config", section="categories", name="new", dir="new")["config"]["categories"][0]["dir"], "new")
        self.addCleanup(lambda: self.control("sab", remove_categories=["new"]))
        self.assertIn("new", self.api(mode="get_cats")["categories"])
        self.add("copperwing 720p", name="Here", cat="new")
        self.later(60)
        self.assertTrue(self.history()[0]["storage"].endswith("/complete/new/Here"))

    def test_a_folder_with_a_star_is_shared_by_all(self):
        self.control("sab", categories={"loose": "loose*"})
        self.addCleanup(lambda: self.control("sab", remove_categories=["loose"]))
        self.add("copperwing 720p", name="Anywhere", cat="loose")
        self.later(60)
        there = self.history()[0]["storage"]
        self.assertTrue(there.endswith("/complete/loose") and os.listdir(there), there)

    def test_a_script_can_call_a_finished_job_a_failure(self):
        self.control("sab", script_fails=1)
        self.addCleanup(lambda: self.control("sab", script_fails=0))
        self.add("copperwing 720p", name="Scripted")
        self.later(60)
        h = self.history()[0]
        self.assertEqual((h["status"], h["fail_message"], os.path.basename(h["storage"])), ("Failed", "Script exit code is 1", "Scripted"))
        self.assertTrue(os.listdir(h["storage"]))

    def test_unpacking_can_be_called_off(self):
        job = self.add("copperwing 720p", name="Off")
        self.later(22.2)
        self.assertEqual(self.history()[0]["status"], "Verifying")
        self.assertEqual(self.api(mode="cancel_pp", value=job)["nzo_ids"], [job])
        h = self.history()[0]
        self.assertEqual((h["status"], h["fail_message"]), ("Failed", "Post-processing was aborted"))
        self.assertEqual(self.api(mode="cancel_pp", value=job)["error"], "item does not exist")

    def test_it_goes_on_by_itself_only_when_told_to(self):
        for resumes in (0, 1):
            self.control("sab", fulldisk_autoresume=resumes)
            self.control("sab", full=True)
            self.control("sab", full=False)
            self.assertEqual(self.queue()["paused"], not resumes)
            self.control("sab", paused=False)
        self.control("sab", fulldisk_autoresume=0)

    def test_it_translates_the_sentences_it_knows(self):
        self.assertEqual(self.api(mode="translate", value="Watched Folder"), {"value": "Watched Folder"})
        self.control("sab", sentences={"Watched Folder": "Bewaakte map"})
        self.addCleanup(lambda: self.control("sab", sentences={}))
        self.assertEqual(self.api(mode="translate", value="Watched Folder"), {"value": "Bewaakte map"})


if __name__ == "__main__":
    unittest.main()
