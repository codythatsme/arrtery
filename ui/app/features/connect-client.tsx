import { useEffect, useRef, useState } from 'react'
import { ApiFailure, send, useRead } from '../api/client'
import { Button, ErrorNote, Link, Modal, Muted, Notice, Row, Section, Stack, Text } from '../design'
import { PairingCopy } from '../design/pairing-copy'
import { PairingQR } from '../design/pairing-qr'
import { clientBase, pairingPayload } from './pairing'

type Invitation = { base: string; code: string; ticket: string; expires: number }
function check(ticket: string, cancel = false) {
  return send('POST clients/check', { ticket, cancel })
}

export function ConnectClient({ music, connected }: { music: boolean; connected: (id: number) => void }) {
  const address = useRead('address', {}, music)
  const base = address.data && clientBase(address.data.address, location.href)
  const [invite, show] = useState<Invitation>()
  const [remaining, setRemaining] = useState(0)
  const [busy, wait] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  // Keep the code out of query caches, URLs and storage. Only the ticket is needed for cleanup.
  const pending = useRef<string | null>('')
  useEffect(() => {
    pending.current = ''
    return () => {
      const ticket = pending.current
      pending.current = null
      if (ticket) void check(ticket, true).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!invite?.code) return
    const { ticket, expires } = invite
    let checking = false
    const timer = setInterval(async () => {
      const left = Math.max(0, Math.ceil((expires - Date.now()) / 1000))
      setRemaining(left)
      if (checking || !pending.current || left % 2) return
      checking = true
      try {
        const { key_id } = await check(ticket)
        if (pending.current !== ticket) return
        if (key_id) {
          pending.current = ''
          show(undefined)
          connected(key_id)
        }
        setError(null)
      } catch (e) {
        if (pending.current !== ticket) return
        if (e instanceof ApiFailure && e.code === 'pairing_expired') {
          pending.current = ''
          setRemaining(0)
          show({ ...invite, code: '' })
          setError(null)
        } else setError(e as Error)
      } finally {
        checking = false
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [invite, connected])

  async function change(next?: string) {
    if (busy) return
    wait(true)
    setError(null)
    try {
      if (pending.current) {
        const ticket = pending.current
        const result = await check(ticket, true).catch((e) => {
          if (e instanceof ApiFailure && e.code === 'pairing_expired') return null
          throw new Error('Could not confirm cancellation. Try again or wait for the code to expire.')
        })
        if (pending.current === null) return
        pending.current = ''
        if (result?.key_id) {
          show(undefined)
          connected(result.key_id)
          return
        }
      }
      show(undefined)
      if (next) {
        const began = Date.now()
        const { code, ticket, expires_in_s } = await send('POST clients/code', undefined)
        if (pending.current === null) {
          await check(ticket, true)
          return
        }
        pending.current = ticket
        setRemaining(expires_in_s)
        show({ base: next, code, ticket, expires: began + expires_in_s * 1000 })
      }
    } catch (e) {
      setError(e as Error)
    } finally {
      wait(false)
    }
  }

  return (
    <Section title="Music clients">
      <Row spread>
        <Muted>Let a client browse your music, search MusicBrainz and request songs and albums.</Muted>
        <Button
          variant="primary"
          disabled={!music || !base}
          busy={busy}
          onClick={() => change(base || undefined)}
        >
          Connect client
        </Button>
      </Row>
      {!music ? (
        <Muted>
          Turn on{' '}
          <Link to="/settings/$section" params={{ section: 'music' }}>
            Music tracking
          </Link>{' '}
          to connect a client.
        </Muted>
      ) : base === null ? (
        <Notice>
          Open arrtery at a local network address your phone can reach or set an HTTPS{' '}
          <Link to="/settings/$section" params={{ section: 'address' }}>
            public address
          </Link>
          . Localhost only works on this device.
        </Notice>
      ) : (
        <ErrorNote error={address.error} />
      )}
      {!invite && <ErrorNote error={error} />}
      {invite && (
        <Modal
          title="Connect client"
          open
          onOpenChange={() => change()}
          description="After signing in with Plex, scan this code in Murmur, or copy it and paste it under Enter Manually. Anyone with the code can browse your music and request songs and albums."
        >
          <Stack>
            <Text strong>{invite.base}</Text>
            {invite.base.startsWith('http:') && (
              <Notice>HTTP is unencrypted. Only pair on a trusted network.</Notice>
            )}
            {remaining > 0 ? (
              <>
                <PairingQR value={pairingPayload(invite.base, invite.code)} />
                <PairingCopy value={pairingPayload(invite.base, invite.code)} />
                <Muted>
                  Single use · Expires in {Math.floor(remaining / 60)}:
                  {String(remaining % 60).padStart(2, '0')}
                </Muted>
              </>
            ) : (
              <Notice>Code expired. Create a new one to connect.</Notice>
            )}
            <ErrorNote error={error} />
            <Row spread>
              <Button disabled={busy} onClick={() => change()}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={() => change(invite.base)}>
                New code
              </Button>
            </Row>
          </Stack>
        </Modal>
      )}
    </Section>
  )
}
