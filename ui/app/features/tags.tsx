import { Actions, ActionRow } from '../design/inspector'
import { Tags as TagIcon, Trash2 } from '../design/icons'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useDraft, useRead, useWrite } from '../api/client'
import type { Tags, TitleDetail } from '../api/schema'
import {
  Button,
  ChoiceBox,
  Data,
  Empty,
  ErrorNote,
  Field,
  Form,
  Modal,
  Muted,
  Notice,
  Row,
  Stack,
} from '../design'

function invalid(name: string) {
  return new TextEncoder().encode(name.trim()).length > 160 || /\p{Cc}/u.test(name)
}

function NameField({
  label,
  value,
  change,
  disabled,
}: {
  label: string
  value: string
  change: (name: string) => void
  disabled: boolean
}) {
  return (
    <Field
      label={label}
      value={value}
      onValue={change}
      disabled={disabled}
      aria-invalid={invalid(value)}
      hint={invalid(value) ? 'Choose a shorter name on one line.' : undefined}
    />
  )
}

export function TagSettings() {
  const tags = useRead('tags')
  const [name, set] = useState('')
  const create = useWrite('POST tags', {}, () => set(''))
  return (
    <Stack gap="lg">
      <Muted>Tags filter the library without affecting downloads.</Muted>
      <Form
        action="Create tag"
        submit={() => create.mutate({ name: name.trim() })}
        pending={create.isPending}
        error={create.error}
        disabled={!name.trim() || invalid(name)}
      >
        <NameField label="New tag" value={name} change={set} disabled={create.isPending} />
      </Form>
      <Data query={tags}>
        {({ tags }) =>
          tags.length ? (
            <Actions>
              {tags.map((tag) => (
                <TagRow key={tag.id} tag={tag} />
              ))}
            </Actions>
          ) : (
            <Empty title="No tags yet" />
          )
        }
      </Data>
    </Stack>
  )
}

function TagRow({ tag }: { tag: Tags['tags'][number] }) {
  const [editing, edit] = useState(false)
  const count = tag.titles.toLocaleString() + (tag.titles === 1 ? ' title' : ' titles')
  return (
    <Modal
      title="Edit tag"
      trigger={
        <ActionRow aria-label={'Edit ' + tag.name} value={count}>
          {tag.name}
        </ActionRow>
      }
      open={editing}
      onOpenChange={edit}
    >
      <EditTag tag={tag} count={count} done={() => edit(false)} />
    </Modal>
  )
}

function EditTag({ tag, count, done }: { tag: Tags['tags'][number]; count: string; done: () => void }) {
  const [name, set] = useState(tag.name)
  const rename = useDraft(tag, 'PUT tags/:id', { id: tag.id }, done)
  const remove = useWrite('DELETE tags/:id', { id: tag.id }, done)
  return (
    <Stack gap="lg">
      <Form
        action={name.trim() !== tag.name && !remove.isPending ? 'Save name' : null}
        submit={() => rename.mutate({ name: name.trim() })}
        pending={rename.isPending}
        error={rename.error}
        disabled={!name.trim() || invalid(name) || name.trim() === tag.name || remove.isPending}
      >
        <NameField
          label="Tag name"
          value={name}
          change={set}
          disabled={rename.isPending || remove.isPending}
        />
      </Form>
      <Actions>
        <ReviewButton
          label="Delete tag"
          icon={Trash2}
          variant="row"
          disabled={rename.isPending}
          detail={
            'Permanently delete “' + tag.name + '”' + (tag.titles ? ' and remove it from ' + count : '') + '.'
          }
          run={(prompt) => remove.mutateAsync(undefined, prompt)}
        />
      </Actions>
    </Stack>
  )
}

export function TitleTags({ title }: { title: TitleDetail }) {
  const [open, show] = useState(false)
  const tags = title.tags.map((tag) => tag.name)
  return (
    <Modal
      title="Edit tags"
      description={title.title}
      open={open}
      onOpenChange={show}
      trigger={
        <ActionRow
          icon={TagIcon}
          aria-label="Edit tags"
          value={tags.length > 2 ? tags.length + ' tags' : tags.join(', ') || 'None'}
        >
          Tags
        </ActionRow>
      }
    >
      <TagChoices title={title} done={() => show(false)} />
    </Modal>
  )
}

function TagChoices({ title, done }: { title: TitleDetail; done: () => void }) {
  const list = useRead('tags')
  const save = useWrite('PUT titles/:id/tags', { id: title.id }, done)
  const [name, set] = useState('')
  const [create, stage] = useState<string[]>([])
  // Only override choices the user touched. Other assignments can change while the editor is open.
  const [changes, update] = useState<Record<number, boolean>>({})
  const assigned = new Set(title.tags.map((tag) => tag.id))
  const checked = (id: number) => changes[id] ?? assigned.has(id)
  const tags = (list.data?.tags ?? []).filter((tag) => checked(tag.id)).map((tag) => tag.id)
  const changed = create.length > 0 || list.data?.tags.some((tag) => checked(tag.id) !== assigned.has(tag.id))
  const query = name.trim().toLowerCase()
  const busy = save.isPending
  const full = tags.length + create.length > 256
  function choose(id: number, value: boolean) {
    update((previous) => ({ ...previous, [id]: value }))
    set('')
  }
  function add() {
    const found = list.data?.tags.find((tag) => tag.name.toLowerCase() === query)
    if (found) choose(found.id, true)
    else if (!create.some((value) => value.toLowerCase() === query)) stage([...create, name.trim()])
    set('')
  }
  return (
    <Data query={list}>
      {(data) => (
        <Stack>
          <Form
            action={query ? 'Add tag' : null}
            variant="outline"
            submit={add}
            disabled={invalid(name) || busy}
          >
            <NameField label="Find or create a tag" value={name} change={set} disabled={busy} />
          </Form>
          <Stack gap="sm">
            {create
              .filter((value) => value.toLowerCase().includes(query))
              .map((value) => (
                <ChoiceBox
                  key={value}
                  label={value}
                  checked
                  disabled={busy}
                  onChange={() => stage(create.filter((n) => n !== value))}
                />
              ))}
            {data.tags
              .filter((tag) => tag.name.toLowerCase().includes(query))
              .map((tag) => (
                <ChoiceBox
                  key={tag.id}
                  label={tag.name}
                  checked={checked(tag.id)}
                  disabled={busy}
                  onChange={(v) => choose(tag.id, v)}
                />
              ))}
          </Stack>
          {full && <Notice>Choose up to 256 tags per title.</Notice>}
          <ErrorNote error={save.error} />
          <Row>
            <Button
              variant="primary"
              disabled={!changed || !!query || full}
              busy={busy}
              onClick={() => save.mutate({ tags, create })}
            >
              Save tags
            </Button>
            <Button disabled={busy} onClick={done}>
              Cancel
            </Button>
          </Row>
        </Stack>
      )}
    </Data>
  )
}
