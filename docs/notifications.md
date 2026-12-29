# Notifications

In **Settings → Connections → Notifications**, choose **Add destination**. Give the destination a name, choose a service and enter its address. Add a second destination for people who want a different set of events.

Under **Event preset**, **Default events** selects requests needing approval, ready-to-watch notices, failed imports, questions and problems with folders or connections. For example, use those defaults for the owner and **Ready requests only** for a shared channel. **Problems only** also covers failed scans, downloads and backups. You can change individual choices after using a preset.

**New requests** has three choices. **All new requests** includes automatically approved requests and requests made by the owner. **Only those needing approval** omits requests answered before the message is prepared. **Off** still lets you select later decisions. Requester names and titles can appear in messages. Check who can see the channel. Set the public address for links or turn links off in Settings.

**Send test message** sends one sample, including when notifications are paused. In dry run, **Check settings** validates the settings locally and sends nothing. When the test works, save the connection. **Pause notifications** stops future deliveries and clears unsent messages for this destination. Changing the destination settings also clears its queue. A request already in flight can still arrive. Saving or resuming never sends old activity.

## Destinations

- For Discord, Slack and compatible services, paste the incoming webhook URL. The URL itself can authorize posts.
- For ntfy, include the topic in the URL. An access token is optional.
- For Gotify, enter the server address and application token.
- For **Custom HTTP**, give the complete URL for a JSON POST. Use HTTPS for private data. HTTP is available for trusted local networks. Arrtery follows no redirects. Only enter addresses you control or trust.

Arrtery keeps addresses, keys, headers and templates private in the connection settings. Enter them again when changing the destination address. Remove saved values you no longer need. Keep the database and its backups private.

### Custom HTTP

Set **Key** for a bearer token, or include your own authorization header. **HTTP headers** accepts a one-line JSON object, for example `{"X-Channel":"projection-room"}`. Use up to 12 unique names made of letters, digits and hyphens. Values must be printable ASCII. Arrtery reserves transport, proxy, forwarding, cookie, origin, content and idempotency headers.

Leave **JSON template** empty for the full payload. A single request for approval looks like this.

```json
{
  "v": 1,
  "from": "arrtery",
  "event": "request.created",
  "id": "arrtery-4-26-26",
  "subject": "Robin requests Copper Sky",
  "words": "Approve or decline under Requests",
  "weight": "quiet",
  "link": "https://library.example/requests",
  "events": [
    { "id": 26, "at": 1760000000, "action": "request.created", "outcome": "pending", "title": 9, "job": "request:12" }
  ]
}
```

The top-level event is the action for one event, `digest` for several or `test` for a sample. The event list carries the individual IDs, times in Unix seconds, action names, outcomes, local title IDs where available and job references. The delivery ID stays the same during retries. The link can be empty.

For a receiver that expects different fields, enter a one-line JSON object such as `{"text":"{{title}} — {{message}}","url":"{{link}}","type":"{{event}}","reference":"{{id}}"}`. Substitutions are JSON-escaped text. They run once. There are no expressions, scripts or file reads. A template can use up to 32 substitutions. Each setting is limited to 4,000 bytes and the expanded template to 64 KiB.

## Delivery and failures

Events are written alongside state changes. Matching active destinations are queued in the same database transaction. Imported history, routine polls and delivery attempts never create notifications. A scan produces a start and a result per folder. Initial recognition of files already present is quiet.

Each destination has an independent worker. Up to 100 events go in a message after 90 quiet seconds or 10 minutes from the first event. The summary shows up to 12 lines. The receiver has 15 seconds to answer with success. Check the connection in Settings for the most recent problem. Fix an invalid address or rejected key and test again.

Arrtery saves a batch before sending and retries failures with increasing delays up to one hour. Delivery expires after a day. If the receiver accepts a post and arrtery stops before recording success, the post may repeat. Receivers can deduplicate on the `Idempotency-Key` header. Test messages have no delivery ID. History is bounded separately for live events and imported events at 100,000 each, trimmed every 1,024 inserts. Under heavy load, pruning can also remove unsent queue entries.

See [setup import](import.md) for reviewed notification settings and the [API](api.md#settings) for subscription fields.

## Event reference

The subscription list in `GET /api/parts` is authoritative. Stable action names also work as filters on [the owner’s activity history](api.md). Use the `job` reference to group related steps. The `trace` field can associate an operation with more detailed diagnostics. The UI’s `/api/events` stream still carries invalidations only.

| Operation | Actions |
| --- | --- |
| Request | `request.created`, `request.approved`, `request.declined`, `request.withdrawn`, `request.ready` |
| Downloader | `download.queued`, `download.completed`, `download.failed`, `download.cancelled` |
| Filing | `import.completed`, `import.failed` |
| Upgrade | `upgrade.suggested`, `upgrade.accepted`, `upgrade.declined`, `upgrade.completed` |
| Library | `library.added`, `library.removed`, `file.imported`, `file.moved`, `file.removed`, `subtitle.added` |
| Scan | `scan.started`, `scan.completed`, `scan.failed` |
| Attention | `question.raised`, `connection.problem`, `folder.problem` |
| Backup | `backup.completed`, `backup.failed` |

Use `request.pending` as a subscription for the subset of `request.created` events needing approval. A download is queued when the client accepts it. Filing records each new file separately from the downloader’s final outcome. A replacement records `upgrade.completed`. A newly recognized local file records `file.imported` after the initial library scan.

### Adding an event

Add a typed action and display label to `core.Action` and include it in `event_options`. Record a committed state change through `store.record_event` in the same write transaction. Use `store.record_operation` for a standalone result. Put local identifiers in `job` and `trace`, and a short display summary in `said`. Omit paths, remote IDs, credentials, response bodies and raw errors. Frequent requests and diagnostic calls belong in traces. Use `store.import_event` with a source and stable external ID for historical records. The unique index prevents duplicates while those records are retained.
