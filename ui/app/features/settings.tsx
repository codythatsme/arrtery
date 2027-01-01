import { MusicPreferences } from './music-settings'
import { NamingForm } from './naming'
import { CleanupSettings } from './cleanup'
import { Blocklist } from './blocklist'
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
  Ban,
  Cable,
  Folder,
  FolderX,
  Music,
  SlidersHorizontal,
  Subtitles,
  Tags,
  FilePenLine,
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
export const settings = {
  Library: [
    ['folders', 'Library folders', Folder, FoldersForm],
    ['music', 'Music tracking', Music, MusicPreferences],
    ['naming', 'File names', FilePenLine, NamingForm],
    ['tags', 'Tags', Tags, TagSettings],
    ['quality', 'Video quality', FileVideo, QualityForm],
    ['languages', 'Audio and subtitles', Subtitles, LanguageForm],
    ['cleanup', 'Removed videos', FolderX, CleanupSettings],
    ['advanced', 'Release rules', SlidersHorizontal, Advanced],
    ['blocklist', 'Blocked releases', Ban, Blocklist],
  ],
  Access: [
    ['people', 'People and approvals', Users, People],
    ['password', 'Owner password', Lock, Password],
    ['keys', 'API keys', KeyRound, Keys],
    ['address', 'Public address', Globe, Address],
  ],
  Server: [
    ['connections', 'Connections', Cable, Connections],
    ['dry-run', 'Dry run', FlaskConical, DryRun],
    ['backups', 'Backups', HardDrive, Backups],
    ['about', 'About and updates', Info, About],
  ],
} as const
