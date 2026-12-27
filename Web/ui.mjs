import {
  PanelLeft,
  NotebookPen,
  Folder,
  FolderOpen,
  SquarePen,
  Plus,
  Search,
  ListX,
  RefreshCw,
  Keyboard,
  SunMoon,
  Settings2,
  Save,
  Undo2,
  Redo2,
  WrapText,
  FileCheck2,
  WandSparkles,
  Columns2,
  Copy,
  Ellipsis,
  BookOpen,
  X,
  FileCode2,
  FileText,
  FileJson,
  FileType2,
  ChevronDown,
  ChevronRight,
  Check,
  Trash2,
  Clock,
  CodeXml,
  Pin,
  PinOff,
  FilePlus2,
  StickyNote,
  FolderTree,
  CornerDownLeft,
  TriangleAlert,
  Braces,
  CheckCheck,
  ArrowRightLeft,
  BookText,
  File,
  Hash,
  PanelRight,
  FolderClosed,
  ExternalLink,
  HardDrive,
  WrapText as Wrap,
  Clipboard,
  CloudOff,
  Scissors,
  ClipboardPaste,
  ClipboardCopy,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  IndentIncrease,
  IndentDecrease,
  Heading,
  Bold,
  Italic,
  List,
  ListOrdered,
  ListChecks,
  Link,
  Image,
  TextQuote,
  Code,
  Parentheses,
  Brackets,
  AtSign,
  Percent,
  FoldVertical,
  UnfoldVertical,
  MessageSquareCode,
  Strikethrough,
  SquareCode,
  ChevronUp,
  CopyPlus,
  TextSelect,
  Minimize2,
  PanelTop,
  SaveAll,
  Share,
} from 'lucide'
const icons = {
  panel: PanelLeft,
  notes: NotebookPen,
  folder: Folder,
  folderOpen: FolderOpen,
  edit: SquarePen,
  plus: Plus,
  search: Search,
  clear: ListX,
  refresh: RefreshCw,
  keys: Keyboard,
  theme: SunMoon,
  settings: Settings2,
  save: Save,
  undo: Undo2,
  redo: Redo2,
  wrap: WrapText,
  checkFile: FileCheck2,
  format: WandSparkles,
  preview: Columns2,
  more: Ellipsis,
  book: BookOpen,
  x: X,
  code: FileCode2,
  text: FileText,
  json: FileJson,
  type: FileType2,
  down: ChevronDown,
  right: ChevronRight,
  check: Check,
  trash: Trash2,
  clock: Clock,
  xml: CodeXml,
  pin: Pin,
  unpin: PinOff,
  new: FilePlus2,
  note: StickyNote,
  tree: FolderTree,
  enter: CornerDownLeft,
  alert: TriangleAlert,
  braces: Braces,
  done: CheckCheck,
  convert: ArrowRightLeft,
  readme: BookText,
  file: File,
  hash: Hash,
  split: PanelRight,
  closed: FolderClosed,
  external: ExternalLink,
  disk: HardDrive,
  clipboard: Clipboard,
  offline: CloudOff,
  share: Share,
  cut: Scissors,
  copy: Copy,
  paste: ClipboardPaste,
  copyCode: ClipboardCopy,
  left: ChevronLeft,
  first: ChevronsLeft,
  last: ChevronsRight,
  indent: IndentIncrease,
  outdent: IndentDecrease,
  heading: Heading,
  bold: Bold,
  italic: Italic,
  bullets: List,
  ordered: ListOrdered,
  tasks: ListChecks,
  link: Link,
  image: Image,
  quote: TextQuote,
  inline: Code,
  fence: SquareCode,
  round: Parentheses,
  square: Brackets,
  at: AtSign,
  percent: Percent,
  foldAll: FoldVertical,
  unfoldAll: UnfoldVertical,
  comment: MessageSquareCode,
  strike: Strikethrough,
  up: ChevronUp,
  duplicate: CopyPlus,
  selectAll: TextSelect,
  compact: Minimize2,
  strip: PanelTop,
  saveAll: SaveAll,
}
export const $ = (s) => document.querySelector(s)
export const $$ = (s) => Array.from(document.querySelectorAll(s))
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export function icon(name, size = 16) {
  const sym = icons[name] || File
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
    sym
      .map(
        ([tag, a]) =>
          '<' +
          tag +
          ' ' +
          Object.entries(a)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>'
      )
      .join('') +
    '</svg>'
  )
}
export function iconsForPage() {
  for (const el of $$('[data-icon]')) {
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
    if (el.title) el.setAttribute('aria-label', el.title)
  }
}
export function fileIcon(id, note = false) {
  const key = note
    ? 'note'
    : id === 'md'
      ? 'readme'
      : id.startsWith('json')
        ? 'json'
        : ['text', 'csv', 'tsv', 'log', 'rst'].includes(id)
          ? 'text'
          : ['html', 'xml', 'vue', 'jsx', 'tsx'].includes(id)
            ? 'xml'
            : 'code'
  const color = note
    ? 'orange'
    : id === 'md'
      ? 'blue'
      : id.startsWith('json')
        ? 'gold'
        : ['python', 'ts', 'tsx', 'css', 'java', 'go', 'xml', 'sql'].includes(id)
          ? 'blue'
          : ['sh', 'toml', 'yaml', 'ini', 'env', 'vue'].includes(id)
            ? 'green'
            : ['js', 'jsx', 'swift', 'rust', 'html'].includes(id)
              ? 'orange'
              : 'neutral'
  return '<span class="docicon ' + color + '">' + icon(key, 16) + '</span>'
}
export const guide = [
  '# Meteor Edit',
  '',
  '把想法記下來，再把程式碼整理好。',
  '',
  '## 快速記事',
  '',
  '按 **⌥⌘N** 隨時叫出記事窗。輸入後自動儲存，',
  '按 **Esc** 收起，或按 **⇧⌘↩** 展開到編輯器。',
  '',
  '## 和模型一起寫程式',
  '',
  '選取下方程式碼，按 **⇧⌘C** 複製成 Markdown',
  '程式碼區塊。沒有選取時，會複製整份文件。',
  '',
  '\x60\x60\x60python',
  'def greet(name: str) -> str:',
  '    return f"你好，{name}！"',
  '',
  'print(greet("Meteor"))',
  '\x60\x60\x60',
  '',
  '## 常用操作',
  '',
  '- **⌘N** 新增文件，**⌘O** 開啟檔案',
  '- **⇧⌘O** 開啟專案資料夾',
  '- **⇧⌘F** 排版，**⇧⌘K** 檢查格式',
  '- **⌘F** 搜尋取代，**⌘L** 前往指定行',
  '- 點工具列左邊的語言名稱可切換分色。',
  '- 貼上 JSON 會自動分色，可用「排版」展開。',
  '',
].join('\n')
export const shortcuts = [
  ['快速記事', '⌥⌘N'],
  ['收起記事並保留內容', 'Esc 或 ⌘↩'],
  ['將記事展開到編輯器', '⇧⌘↩'],
  ['新增文件', '⌘N'],
  ['開啟檔案', '⌘O'],
  ['開啟資料夾', '⇧⌘O'],
  ['儲存 ／ 另存新檔', '⌘S ／ ⇧⌘S'],
  ['關閉 ／ 重開分頁', '⌘W ／ ⇧⌘T'],
  ['尋找與取代', '⌘F'],
  ['前往行號', '⌘L'],
  ['格式化文件', '⇧⌘F'],
  ['檢查格式', '⇧⌘K'],
  ['複製為 Markdown 程式碼區塊', '⇧⌘C'],
  ['插入程式碼區塊', '⇧⌘B'],
  ['Markdown 預覽', '⇧⌘V'],
  ['增加 ／ 減少縮排', 'Tab ／ ⇧Tab'],
  ['切換行註解', '⌘/'],
  ['切換側邊欄', '⌘B'],
  ['自動換行', '⌥Z'],
  ['放大 ／ 縮小字體', '⌘+ ／ ⌘−'],
]
