# Meteor Edit

給 macOS 的繁體中文文字與程式碼編輯器。用 **⌥⌘N** 隨手記事，在主視窗整理模型回覆、檢查 JSON 和編輯專案。語法分色、排版與 Markdown 預覽都在本機完成。無須模型帳號或 API 金鑰，沒有 FTP 功能。

[下載 macOS 版本](https://github.com/hoiyu915-droid/meteor.edit/releases/latest) · [範例檔案](Examples/) · [從原始碼建置](#從原始碼建置)

![Markdown 的編輯工具列與即時預覽](docs/markdown.png)

## 快速開始

1. 在 macOS 14 或更新版本開啟 Meteor Edit。支援 Apple Silicon 和 Intel。下載版使用本機臨時簽章，未經 Apple 公證，macOS 可能會限制首次開啟。
2. 在任何程式中按 **⌥⌘N**，或點選單列的記事圖示。輸入內容後會自動儲存。按 **Esc** 或 **⌘↩** 收起，按 **⇧⌘↩** 在主視窗繼續編輯。
3. 按 **⌘N** 新增文件，貼上 JSON 物件或陣列即可看到分色。按 **⇧⌘F** 排版，按 **⇧⌘K** 檢查。選取程式碼後，按 **⇧⌘C** 複製為附語言標記的 Markdown 程式碼區塊。
4. 按 **⇧⌘O** 開啟專案資料夾。用左側「記事」和「專案」切換檢視，或用 **⌘B** 隱藏側邊欄。

主視窗左上角是 macOS 的關閉、最小化和全螢幕按鈕。關掉主視窗後，快速記事仍可使用。按 **⌘Q** 結束程式後，全域快捷鍵也會停止。

## 頂部工具列

第一排有新增、開啟、儲存、全部儲存、分享、剪下、複製、貼上、復原、重做、尋找與取代、自動換行，以及適用的排版、檢查和預覽。分享按鈕會開啟 macOS 分享選單，有選取時使用選取範圍，否則使用整份文件的文字。

第二排會隨文件格式切換。把游標停在圖示上可看到說明，空間不足時按右側的「⋯」。可從「顯示」選單開關這排工具。

| 文件 | 常用工具 |
| --- | --- |
| Markdown 與記事 | 一至六級標題、粗體、斜體、刪除線、項目清單、編號、待辦、引用、連結、圖片語法、行內程式碼與程式碼區塊 |
| JSON 與 JSON Lines | 縮排、摺疊、展開、壓縮、陣列與逐行記錄互轉、配對括號及引號、冒號、逗號 |
| 程式碼 | 行註解、複製或移動整行、縮排、摺疊、展開、前往行號、括號、引號與反引號 |
| 快速記事浮窗 | 復原、重做、項目清單、待辦清單、展開至主視窗、儲存並收起 |

## JSON 與程式碼

![深色外觀下的 JSON 分色與編輯工具列](docs/json.png)

鍵名、字串、數字、布林值與 `null` 有不同顏色。新建的 Markdown 文件、純文字檔和在主視窗打開的快速記事可自動辨識 JSON、JSONL、JSONC 和 JSON5。既有的 Markdown 文件保留 Markdown 模式，標示為 JSON 的程式碼區塊仍會分色。點工具列的語言名稱可手動切換，或在設定關閉自動辨識。

- 內建 [63 種語言與文字格式](Web/formats.json)，可辨識 `AGENTS.md`、`CLAUDE.md`、`.env`、`Dockerfile`、`Makefile`、`tsconfig.json` 和 `.ipynb` 等檔案。Notebook 顯示 JSON 原始碼，程式不會執行專案程式碼。
- **排版**支援 JSON、JSONC、JSON5、JSONL、Markdown、Python、JavaScript、JSX、TypeScript、TSX、HTML、CSS、SCSS、Less、Vue、GraphQL 和 YAML。由使用者觸發，儲存時不會強制排版。
- **檢查**支援 JSON、JSONC、JSON5、JSONL、YAML、TOML、XML 和 Python。JSONL 保持每行一筆。JSON 陣列與 JSONL 互轉會在新分頁顯示結果，保留原稿、長整數和數字的原始寫法。
- 支援 UTF-8、UTF-8 BOM 及帶 BOM 的 UTF-16，保留 LF、CRLF 或 CR。單檔上限為 64 MiB。超過 200 萬個 UTF-16 單位會停用整份排版、檢查和自動換行，JSON 系列仍會為畫面可見的部分分色。

## 常用快捷鍵

| 操作 | 快捷鍵 |
| --- | --- |
| 開啟、儲存、另存新檔、全部儲存 | ⌘O、⌘S、⇧⌘S、⌥⌘S |
| 復原、重做 | ⌘Z、⇧⌘Z |
| 尋找與取代、前往行號 | ⌘F、⌘L |
| 增加縮排、減少縮排、切換行註解 | Tab、⇧Tab、⌘/ |
| Markdown 預覽、插入程式碼區塊 | ⇧⌘V、⇧⌘B |
| 切換自動換行、關閉分頁、重開分頁 | ⌥Z、⌘W、⇧⌘T |
| 查看快捷鍵 | ⇧⌘/ |

## 本機資料與 Finder

一般文件手動儲存。快速記事是獨立的 Markdown 檔案，存放在 `~/Library/Application Support/Meteor Edit/QuickNotes/`。第一行用作記事標題，可搜尋、置頂或移到垃圾桶。意外中斷時，未儲存的文件會從同一資料夾旁的 `Recovery/` 以草稿形式開啟。記事和草稿都以明文存放。

App 會向 macOS 宣告支援的檔案類型，安裝時不會批次改寫現有的開啟設定。要指定一類檔案，請在 Finder 選取範例檔，按 **⌘I**，在「打開檔案的應用程式」選擇 Meteor Edit，再按「全部更改」。若只想指定單一檔案，可在主視窗開啟後選「檔案 → 將此檔案設為用 Meteor Edit 開啟」。後者適合 `.env`、`.gitignore` 等隱藏檔案。開啟對話框按 **⇧⌘.** 可顯示隱藏檔案。

## 從原始碼建置

需要 macOS 14 或以上、Xcode Command Line Tools、Python 3、Node.js 22.12 或以上及 npm。

```sh
npm ci
./Tests/run-unit.sh
ME_HEADLESS=1 ./Tests/run-integration.sh
./build.sh
```

App 位於 `~/Library/Caches/local.meteor.MeteorEdit/Build/Dist/Meteor Edit.app`。執行 `./Tools/package.sh` 會建置通用版本，檢查簽章、架構、資源與檔案類型，並將 ZIP 及 SHA-256 清單輸出至 `Build/Release/<版本>/`。

測試 App 有獨立的識別碼、資料目錄及剪貼簿。整合測試會在 `Build/test-*` 產生範例畫面。省略 `ME_HEADLESS=1` 可以另外測試快速記事浮窗的鍵盤焦點。

原生視窗、檔案、選單列與快捷鍵由 AppKit 管理。WKWebView 載入本機的 CodeMirror 6、Prettier、Ruff WebAssembly、Marked 和 DOMPurify 等元件。內附相依套件的授權資訊可從「輔助說明 → 第三方軟體授權」查看。本倉庫公開原始碼，未另行指定專案授權條款。
