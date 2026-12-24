# https, and arrtery away from home

arrtery itself speaks plain http, on port 4747. That is fine at home. Something in front of it should speak https when

- you use it on a phone: without https a browser gives the app no graphics chip, and it stutters;
- you use it from outside: a password should not travel in the open.

If you only want it for yourself and your family, take [Tailscale](#tailscale). Nothing is open to the internet then. If you have a name of your own and a server that is reachable, take [Caddy](#caddy), or whatever you have already.

In these examples arrtery runs on the same machine, and `arrtery.example.com` stands for your own name. If the proxy runs in Docker beside arrtery, write `arrtery:4747` in place of `127.0.0.1:4747`.

## Tailscale

[Serve](https://tailscale.com/kb/1242/tailscale-serve) gives arrtery a name and a certificate that only your own devices can reach:

```sh
tailscale serve --bg localhost:4747
tailscale serve status              # says the address
```

It stays that way after a restart. The first line with `off` behind it ends it. It wants [HTTPS certificates](https://tailscale.com/kb/1153/enabling-https) switched on for your network once, and says so when they are not.

## Caddy

[Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) gets the certificate by itself, sends events on at once, and passes on everything arrtery wants to know. This is the whole of it:

```caddyfile
arrtery.example.com {
	reverse_proxy 127.0.0.1:4747
}
```

## nginx

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name arrtery.example.com;
    ssl_certificate     /etc/ssl/arrtery.example.com.pem;
    ssl_certificate_key /etc/ssl/arrtery.example.com.key;

    location / {
        proxy_pass http://127.0.0.1:4747;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;

        # What happens is told as it happens, on a line that stays open.
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

`http2 on;` wants nginx 1.25.1 or newer. Before that it is `listen 443 ssl http2;`.

## HAProxy

```haproxy
defaults
    mode http
    timeout connect 5s
    timeout client  60s
    timeout server  60s
    timeout http-request 10s

frontend https
    bind :443 ssl crt /etc/ssl/private/arrtery.example.com.pem alpn h2,http/1.1
    http-request set-header X-Forwarded-Proto https
    use_backend arrtery if { hdr(host) -i arrtery.example.com }

backend arrtery
    server arrtery 127.0.0.1:4747
```

HAProxy passes answers on as they come, so there is nothing to switch off. The two timeouts are about silence and not about length, and arrtery is never silent for longer than twenty seconds.

## Anything else

What a proxy has to do for arrtery:

| | |
|---|---|
| **Not gather up `/api/events`** | It is one answer that never ends, [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html). A proxy that keeps it until it is full shows an app where nothing moves. arrtery says something every 20 seconds, so a timeout for silence may be 30 seconds or more |
| **Let a slow answer take its time** | The app is five megabytes. On a thin line that takes minutes |
| **Pass on `Host`**, or put it into `X-Forwarded-Host` | arrtery refuses changes that a page of another site sends, and goes by this where a browser does not say it itself. Browsers do say it over https |
| **Say `X-Forwarded-Proto: https`**, or `Forwarded: proto=https` | Then the cookie is one that a browser never sends without https. Nobody has to be trusted for that: whoever lies about it only makes their own cookie stricter |
| **Leave `Cookie`, `Origin`, `Sec-Fetch-Site`, `X-Arrtery` and `Last-Event-ID` alone** | |

arrtery believes no header about *who* is asking, neither `X-Forwarded-For` nor one with a user's name in it. A proxy with a sign-in of its own in front of it is fine, and arrtery asks for its own password all the same.

**Below a path**, such as `https://home.example.com/arrtery/`, works when the proxy takes the path away again before it asks arrtery, and the address ends in a slash. In Caddy that is `handle_path /arrtery/*`, in nginx `location /arrtery/ { proxy_pass http://127.0.0.1:4747/; … }`.

**Only the proxy should reach it?** Start arrtery with `--address 127.0.0.1`. For one that starts by itself, say it once: `sudo ~/.local/bin/arrtery service install --address 127.0.0.1`, without `sudo` on a Mac. In Docker, give it no `ports` and put both on one network.

## Is it right?

Open arrtery through the new address and sign in. Then, in Settings, press something in one window and look at it in another: it changes there within a second. If it only does after a minute or so, the proxy gathers up events.
