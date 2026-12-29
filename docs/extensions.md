# Writing an extension

Everything arrtery knows about the outside is an extension: where to search, what downloads, what plays, who asks, where subtitles and messages come from. The ones that come with it have no access that yours would not have.

An extension is a package in [Blood](https://github.com/anomalyco/blood), in a folder of its own under [`server/extensions/`](../server/extensions/). It is compiled into arrtery, so adding one means building arrtery again: there is no way yet to drop one into a running arrtery. You need what [CONTRIBUTING.md](../CONTRIBUTING.md) says, and `./dev setup` once.

This page adds a small one, from nothing to messages that arrive. It is for a doorbell that does not exist: post a line of text to it, and it says it out loud.

## 1. The package

`server/extensions/doorbell/package.blood`:

```blood
/// Says things out loud on a doorbell. Its documentation: https://doorbell.example/api
Package {
    name: "doorbell"
    caps: []
    deps: [Dep { name: "arrtery" }]
}
```

It names `arrtery`, the public interface, and nothing else of ours. `caps: []` means it can touch neither the disk nor the network nor the clock by itself. `./dev check` holds it to that. Say in the first lines where the service is documented, because somebody will have to look it up again.

## 2. What it is, and what it needs to know

`server/extensions/doorbell/doorbell.blood`:

```blood
namespace doorbell

pub fn parts() -> Vec<arrtery.Part> {
    [arrtery.Part {
        id: "doorbell", name: "Doorbell", role: .Notifier
        about: "Speaks at your front door"
        settings: [
            arrtery.Setting { key: "address", label: "Address", needed: true, leads: true, help: "Such as http://192.0.2.44. On the back of the doorbell." }
            arrtery.Setting { key: "key", label: "Key", input: .Secret, needed: true, help: "Doorbell app: Other programs" }
        ]
    }]
}

/// Lives for as long as the settings stay the same, so it may remember things between two messages.
pub layer Doorbell(config: arrtery.PartConfig): arrtery.Notifier needs { arrtery.Web } {
    fn tell(note: arrtery.Message) -> () fails { arrtery.Problem } {
        let a = arrtery.Web.send(arrtery.WebRequest {
            method: "POST", url: "${arrtery.address(config.setting("address"), "/say")}/say"
            headers: [arrtery.Pair { key: "X-Key", value: config.setting("key") }, arrtery.Pair { key: "Content-Type", value: "text/plain" }]
            body: std.bytes.of_str(note.subject), wait_ms: 10_000
        })?
        match a.status {
            200 | 204 => {}
            401 | 403 => fail arrtery.Problem { cause: .Login, said: "Doorbell rejects this key" }
            404 => fail arrtery.Problem { cause: .Setup, said: "Not a doorbell. Check the address." }
            _ => fail arrtery.Problem { cause: .Offline, said: "Doorbell error ${a.status}" }
        }
    }
}
```

- **A `Part`** is what people see: arrtery draws the form in setup and Settings from it, checks it, stores it, and tries it before it is kept. You write no screen.
- **A setting that is `needed`** stands in the form at once. All others are folded away behind *More*, so whatever it does not work without has to be marked, a key above all.
- **A setting that `leads`** decides where secrets are sent. When it changes, arrtery wants the secrets typed again, so that nobody can have them sent elsewhere.
- **Several of one thing**, such as two doorbells that ring together: name it in the part, `several: "Doorbell"`, and mark the settings that are asked of `each`. `config.how_many("address")` says how many there are, and `config.setting_of("address", 2)` is the second one's.
- **`PartConfig`** has what was typed, and a folder of your own (`config.home`) for what may get lost.
- **`arrtery.Web`** is the only way out. It checks certificates, ends in time, and never puts a secret into what it reports.
- **A request that only asks says `changes: false`.** In a dry run (**Settings, Dry run**) no other request is sent: it fails with the cause `Paused`. That is not an error. A look that would only have tidied up something goes on without it, or whoever is asked counts as broken for as long as the dry run lasts. Whatever leaves everything over there as it was is one that asks, signing in included.
- **When something goes wrong** there are two things to say. A `Problem` is trouble on our side: `cause` decides whether arrtery waits, asks the owner or tries again later, and `said` is shown as it is, so write it for somebody who has never run a server. A `Fault` is about one upload that is no good. Only what fetches or hands over uploads has that one. When parts did not come because somebody who may have them could not be asked, that is the fault kind `Unasked`: the upload may be fine tomorrow.

| Role | The service you fill in | Look at |
|---|---|---|
| `Source` | knows which uploads there are | [`newznab`](../server/extensions/newznab/) |
| `Downloader` | fetches one and hands over its files | [`sabnzbd`](../server/extensions/sabnzbd/) |
| `MediaServer` | plays the library, and says who watches | [`jellyfin`](../server/extensions/jellyfin/), [`plex`](../server/extensions/plex/) |
| `Requests` | has lists of what people would like | [`plex`](../server/extensions/plex/) |
| `Subtitles` | finds subtitles | [`opensubtitles`](../server/extensions/opensubtitles/) |
| `Notifier` | tells people things | [`webhook`](../server/extensions/webhook/) |
| `Catalogue` | knows names, episodes, dates and posters | [`tvmaze`](../server/extensions/tvmaze/) |

Every `Notifier` gets the same [subscription controls and delivery queue](notifications.md). The app matches events and prepares the message. `Message.events` contains the individual event references, and `Message.delivery` identifies a batch across retries. Test messages have neither events nor an ID. Send one message per call. Return a safe problem on failure and let arrtery retry.

What each function has to do is written beside it, in [`server/arrtery/`](../server/arrtery/). Some have a default for those that cannot do it. `MediaServer.held` is one: a media server mostly knows what every file is, and says so a portion at a time, as a place of ours with the numbers that others know the film or the show by. It also says where each file lies in its own writing (`there`), whether or not that is a place of ours: from that arrtery finds out what it calls our folders, and nobody has to type it in. arrtery asks when it cannot tell itself, and takes it for evidence, and no more. One that leaves it out knows nothing, and nothing else changes.

A Downloader that fetches by itself, without another program, is an engine, such as [`usenet`](../server/extensions/usenet/). It gets `arrtery.Tcp`, a connection that speaks whatever the engine does, and `arrtery.Workspace`, two folders to work in, and does its work in `Downloader.work`.

## 3. Tests, without the real thing

Never point a test at a real service. `arrtery.Web.Canned` plays one: what it should be asked, and what it answers.

`server/extensions/doorbell/doorbell_tests.blood`:

```blood
namespace doorbell

fn config() -> arrtery.PartConfig {
    let settings: Map<str, str> = Map.new()
    settings.insert("address", "http://192.0.2.44/")
    settings.insert("key", "s3cret")
    arrtery.PartConfig { settings, roots: [], home: "" }
}
/// What came of ringing it, when it answers with this.
fn rung(status: u32) -> Option<arrtery.Problem> {
    let expected = arrtery.Exchange { method: "POST", url: "http://192.0.2.44/say", sends: [arrtery.Pair { key: "X-Key", value: "s3cret" }], body: .Some(b"Copperwing is here"), status }
    provide { arrtery.Web.Canned([expected]), Doorbell(config()) } {
        (try arrtery.Notifier.tell(arrtery.Message { subject: "Copperwing is here", words: "It can be watched now." })).err()
    }
}

test "it says the subject, once, with its key" { assert rung(204) == .None }

test "what goes wrong is said in words, and never with the key" {
    for (status, cause) in [(401u32, arrtery.Cause.Login), (404, .Setup), (503, .Offline)] {
        let problem = rung(status) ?? { fail std.NotFound {} }
        assert problem.cause == cause && !problem.said.contains("s3cret")
    }
}
```

```sh
./dev slot blood test doorbell
```

Every role also has rules that all extensions of its kind keep: a message arrives once, a job is found under its download's number, a site that is down blames no upload. They are in [`server/trial/`](../server/trial/), and `mock_tests.blood` in the bundled extensions shows how to run yours through them, against the [mock server](mock-server.md). If you want yours to come with arrtery, it has to keep them.

## 4. Tell arrtery that it is there

[`server/app/extensions.blood`](../server/app/extensions.blood) is the one file that names extensions. Add three lines: to `parts_with`, to `do_job`, and, because a messenger has a loop of its own, to `stay_with`.

```diff
     all.append_move(move webhook.parts())
+    all.append_move(move doorbell.parts())
```

```diff
         "webhook" => provide { webhook.Webhook(config) } { as_notifier(job)? }
+        "doorbell" => provide { doorbell.Doorbell(config) } { as_notifier(job)? }
```

```diff
         "webhook" => provide { webhook.Webhook(config) } { provide { RedactedNotifier(hidden) } { keep_told(v)? } }
+        "doorbell" => provide { doorbell.Doorbell(config) } { provide { RedactedNotifier(hidden) } { keep_told(v)? } }
```

And one to the list of packages in [`server/app/package.blood`](../server/app/package.blood):

```diff
         Dep { name: "webhook", allow_ffi: true }
+        Dep { name: "doorbell" }
```

That is all of it. The top of the file says which roles want a line where. One more for whoever draws the app: [`contract/parts.json`](../contract/parts.json) has every form there is, and `./dev e2e -k forms` shows what yours adds to it.

## 5. Look at it

```sh
./dev run
```

In Settings, under *Messages*, there is a Doorbell now, with your form. Whatever you type as its address can be the mock server's letter box, `http://localhost:4748/hook/doorbell`: it takes anything, and `./dev mock requests -X GET service=hook` says what came.

## Before you send it

- `./dev verify` is green.
- The words a person reads are few: a label, a short error, no explanations. [AGENTS.md](../AGENTS.md#words-on-screen) has the rules.
- You worked from the service's own documentation, and did not read the source of the programs that [CONTRIBUTING.md](../CONTRIBUTING.md) names.
- Nothing real is in it: no address, key, or name of anything somebody has.

`tests/e2e/extension_page_tests.blood` follows this page to the letter, so it is as true as the day it was written.
