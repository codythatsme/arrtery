import { isRecord, present, orElse, partition, trimChars } from './fixtures.ts'
import { Reply, as_json } from './serve.ts'

// Where messages arrive. Takes anything, and four addresses are as particular as the real ones:
//
// /hook/discord/…          https://docs.discord.com/developers/resources/webhook#execute-webhook
// /hook/slack/…            https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
// /hook/ntfy               https://docs.ntfy.sh/publish/#publish-as-json: JSON goes to the root, and names its topic
// /hook/gotify/message     https://gotify.net/docs/pushmsg
//
// Read what came with GET /mock/requests?service=hook.
export const GOTIFY_KEY = 'mock-gotify-key'
export const NTFY_KEY = 'mock-ntfy-key'
export class Hook {
  answer(r, refuse) {
    const [first, , rest] = partition(trimChars(r.path, '/', 's'), '/')
    const play =
      { discord: this.discord, slack: this.slack, ntfy: this.ntfy, gotify: this.gotify }[first] ?? null
    if (present(play)) {
      if (r.method !== 'POST') {
        return new Reply(200, '<!doctype html><title>Welcome</title>', 'text/html')
      }
      const said = r.json()
      return play(r, rest, isRecord(said) ? said : {}, refuse)
    }
    return present(refuse) ? new Reply(403, 'no') : new Reply(200, 'ok\n')
  }
  discord(r, rest, said, refuse) {
    if (present(refuse)) {
      return as_json({ message: 'Invalid Webhook Token', code: 50027 }, 401)
    }
    const embeds = orElse(said.embeds ?? null, [])
    if (!present(said.content ?? null) && !present(embeds)) {
      return as_json({ message: 'Cannot send an empty message', code: 50006 }, 400)
    }
    if (
      ((said.content ?? null) || '').length > 2000 ||
      embeds.map((e) => (e.title ?? '').length > 256 || (e.description ?? '').length > 4096).some(Boolean) ||
      r.header('Content-Type') !== 'application/json'
    ) {
      return as_json({ message: 'Invalid Form Body', code: 50035, errors: {} }, 400)
    }
    return r.arg('wait') === 'true'
      ? as_json({ id: '1200000000000000001', type: 0, content: said.content ?? '', embeds })
      : new Reply(204)
  }
  slack(r, rest, said, refuse) {
    if (present(refuse)) {
      return new Reply(403, 'invalid_token')
    }
    return present(said.text ?? null) ? new Reply(200, 'ok') : new Reply(400, 'no_text')
  }
  ntfy(r, rest, said, refuse) {
    if (refuse || !['', 'Bearer ' + NTFY_KEY].includes(r.header('Authorization'))) {
      return as_json(
        {
          code: 40101,
          http: 401,
          error: 'unauthorized',
          link: 'https://ntfy.sh/docs/publish/#authentication',
        },
        401,
      )
    }
    const [topic, text] = present(rest)
      ? [rest, r.body.toString()]
      : [said.topic ?? null, said.message ?? null]
    if (!present(topic)) {
      return as_json({ code: 40009, http: 400, error: 'invalid request: topic invalid' }, 400)
    }
    return as_json({
      id: 'sPs71M8A2T',
      time: 1798135200,
      expires: 1798178400,
      event: 'message',
      topic,
      message: text || 'triggered',
    })
  }
  gotify(r, rest, said, refuse) {
    if (rest !== 'message') {
      return as_json({ error: 'Not Found', errorCode: 404, errorDescription: 'page not found' }, 404)
    }
    if (refuse || (r.header('X-Gotify-Key') || r.arg('token')) !== GOTIFY_KEY) {
      return as_json(
        {
          error: 'Unauthorized',
          errorCode: 401,
          errorDescription: 'you need to provide a valid access token or user credentials to access this api',
        },
        401,
      )
    }
    if (!present(said.message ?? null)) {
      return as_json(
        { error: 'Bad Request', errorCode: 400, errorDescription: "Field 'message' is required" },
        400,
      )
    }
    return as_json({
      id: 25,
      appid: 5,
      message: said.message,
      title: said.title ?? '',
      priority: said.priority ?? 0,
      date: '2026-12-24T18:00:00Z',
    })
  }
}
