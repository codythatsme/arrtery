import { TagSettings } from './tags'
import { Connections } from './connections'
import {
  FoldersForm,
  QualityForm,
  LanguageForm,
  AdvancedForm,
  AddressForm,
  BackupForm,
  DryRunForm,
} from './preferences'
import { Password, Keys, People, About } from './account'
import { Data } from '../design'
import { useRead } from '../api/client'
import {
  Cable,
  Folder,
  SlidersHorizontal,
  Subtitles,
  Tags,
  FileVideo,
  Globe,
  HardDrive,
  FlaskConical,
  Users,
  KeyRound,
  Lock,
  Info,
} from '../design/icons'

function Advanced() {
  const q = useRead('advanced')
  return <Data query={q}>{(d) => <AdvancedForm d={d} />}</Data>
}
function Address() {
  const q = useRead('address')
  return <Data query={q}>{(d) => <AddressForm d={d} />}</Data>
}
function Backups() {
  const q = useRead('backups')
  return <Data query={q}>{(d) => <BackupForm d={d} />}</Data>
}
export function DryRun() {
  const q = useRead('dry-run')
  return <Data query={q}>{(d) => <DryRunForm d={d} />}</Data>
}
export const settings = [
  ['connections', 'Connections', Cable, Connections, 'Media servers, search sites and downloaders'],
  ['folders', 'Folders', Folder, FoldersForm, 'Film and TV show locations'],
  ['tags', 'Tags', Tags, TagSettings, 'Organise films and shows with labels'],
  ['quality', 'Quality', FileVideo, QualityForm, 'Resolution, size and release exclusions'],
  ['languages', 'Languages', Subtitles, LanguageForm, 'Audio and subtitle preferences'],
  ['advanced', 'Advanced', SlidersHorizontal, Advanced, 'Release filters and automatic replacements'],
  ['dry-run', 'Dry run', FlaskConical, DryRun, 'Pause downloads and file changes'],
  ['people', 'People', Users, People, 'Watchlist requests and automatic approval'],
  ['password', 'Password', Lock, Password, 'Change your owner password'],
  ['keys', 'API keys', KeyRound, Keys, 'Manage access for other apps'],
  ['address', 'Public address', Globe, Address, 'Links in notifications'],
  ['backups', 'Backups', HardDrive, Backups, 'Daily schedule and manual backups'],
  ['about', 'About and updates', Info, About, 'Server version, updates and licences'],
] as const
