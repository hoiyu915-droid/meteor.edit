"""Generate the macOS app manifest and exact supported extension list."""

import json
import os
import pathlib
import plistlib
import sys

types = json.loads(pathlib.Path("Tools/types.json").read_text())
formats = json.loads(pathlib.Path("Web/formats.json").read_text())
version = json.loads(pathlib.Path("package.json").read_text())["version"]
test = os.environ.get("ME_TEST") == "1"
meta = dict(
    CFBundleName="Meteor Edit",
    CFBundleDisplayName="Meteor Edit",
    CFBundleExecutable="MeteorEdit",
    CFBundleIdentifier="local.meteor.MeteorEdit" + (".Test" if test else ""),
    CFBundleVersion="110",
    CFBundleShortVersionString=version,
    CFBundleInfoDictionaryVersion="6.0",
    CFBundlePackageType="APPL",
    CFBundleIconFile="MeteorEdit.icns",
    LSMinimumSystemVersion="14.0",
    CFBundleDevelopmentRegion="zh-Hant",
    CFBundleLocalizations=["zh-Hant", "en"],
    NSHighResolutionCapable=True,
    NSHumanReadableCopyright="Meteor Edit · 本機文字與程式碼編輯器",
    NSPrincipalClass="NSApplication",
    NSRequiresAquaSystemAppearance=False,
    NSSupportsAutomaticTermination=False,
    NSSupportsSuddenTermination=False,
)
source_languages = {
    "js",
    "ts",
    "tsx",
    "jsx",
    "python",
    "go",
    "rust",
    "cs",
    "scala",
    "kotlin",
    "groovy",
    "dart",
    "lua",
    "sql",
    "julia",
    "hcl",
    "vue",
    "svelte",
    "astro",
}
groups = {}
declarations = []
plan = []
for lang, label, extensions, fence in formats:
    for ext in extensions.split():
        uti = types[ext]
        # macOS also associates this extension with Adobe electronic documents.
        if ext == "edn" and uti == "com.adobe.edn":
            continue
        if uti is None:
            uti = "local.meteor.meteoredit." + ext
            parent = (
                "public.source-code"
                if lang in source_languages
                else "public.plain-text"
            )
            declarations.append(
                dict(
                    UTTypeIdentifier=uti,
                    UTTypeDescription=f"{label} (.{ext})",
                    UTTypeConformsTo=[parent],
                    UTTypeTagSpecification={"public.filename-extension": [ext]},
                )
            )
        if uti in {
            "public.item",
            "public.data",
            "public.text",
            "public.content",
            "public.source-code",
        }:
            raise ValueError(f"Refusing generic type {uti} for .{ext}")
        groups.setdefault(uti, dict(label=label, ext=[]))["ext"].append(ext)
        plan.append(dict(ext=ext, uti=uti, label=label))
if not test:
    meta["CFBundleDocumentTypes"] = [
        dict(
            CFBundleTypeName=group["label"],
            CFBundleTypeRole="Editor",
            LSHandlerRank="Alternate",
            LSItemContentTypes=[uti],
            CFBundleTypeExtensions=group["ext"],
        )
        for uti, group in groups.items()
    ]
    meta["UTImportedTypeDeclarations"] = declarations
    pathlib.Path("Build/registered-types.json").write_text(
        json.dumps(plan, ensure_ascii=False, indent=2)
    )
with open(sys.argv[1], "wb") as file:
    plistlib.dump(meta, file)
