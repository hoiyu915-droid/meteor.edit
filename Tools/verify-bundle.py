#!/usr/bin/env python3
"""Check a release bundle and optionally its distributable archive on macOS."""

import hashlib
import json
import plistlib
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_FILES = {
    "Contents/Info.plist",
    "Contents/MacOS/MeteorEdit",
    "Contents/_CodeSignature/CodeResources",
    "Contents/Resources/MeteorEdit.icns",
    "Contents/Resources/ThirdParty.txt",
    "Contents/Resources/ruff.wasm",
    "Contents/Resources/Editor/index.html",
    "Contents/Resources/Editor/mark.svg",
    "Contents/Resources/Editor/editor.css",
    "Contents/Resources/Editor/editor.js",
    "Contents/Resources/Editor/format.js",
}


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def verify(app, archive=None):
    version = json.loads((ROOT / "package.json").read_text())["version"]
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(
        info["CFBundleIdentifier"] == "local.meteor.MeteorEdit",
        "Unexpected app identifier",
    )
    require(info["CFBundleShortVersionString"] == version, "Unexpected app version")
    require(
        info["LSMinimumSystemVersion"] == "14.0", "Unexpected minimum macOS version"
    )
    require(info["CFBundleExecutable"] == "MeteorEdit", "Unexpected executable")
    files = set()
    for path in app.rglob("*"):
        require(not path.is_symlink(), f"Unexpected link in app: {path}")
        if path.is_file():
            files.add(path.relative_to(app).as_posix())
    require(files == EXPECTED_FILES, f"Bundle mismatch: {files ^ EXPECTED_FILES}")
    binary = app / "Contents/MacOS/MeteorEdit"
    archs = subprocess.check_output(["lipo", "-archs", binary]).decode().split()
    require(set(archs) == {"arm64", "x86_64"}, "Both CPU architectures are required")
    subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
    groups = info["CFBundleDocumentTypes"]
    require(
        all(group["LSHandlerRank"] == "Alternate" for group in groups),
        "Unexpected default rank",
    )
    declared = {ext for group in groups for ext in group["CFBundleTypeExtensions"]}
    extensions = set(json.loads((ROOT / "Tools/types.json").read_text())) - {"edn"}
    require(
        declared == extensions, f"Unexpected file extensions: {declared ^ extensions}"
    )
    resources = app / "Contents/Resources"
    for name in ("editor.css", "index.html", "mark.svg"):
        require(
            (resources / "Editor" / name).read_bytes()
            == (ROOT / "Web" / name).read_bytes(),
            f"Resource mismatch: {name}",
        )
    require(
        "window.__me" not in (resources / "Editor/editor.js").read_text(),
        "Test bridge in release",
    )
    require(b"ME_TEST_SCRIPT" not in binary.read_bytes(), "Test code in release")
    require(
        (resources / "ruff.wasm").read_bytes().startswith(b"\0asm"),
        "Invalid Ruff module",
    )
    notices = (resources / "ThirdParty.txt").read_text()
    for package in (
        "@codemirror/view",
        "prettier",
        "@astral-sh/ruff-wasm-web",
        "lucide",
        "dompurify",
    ):
        require(package + "  " in notices, f"Missing third-party notice for {package}")
    print(
        f"Verified {version}, {len(files)} bundle files, {len(declared)} extensions, {len(groups)} types"
    )
    if not archive:
        return
    require(
        archive.name == f"Meteor-Edit-{version}-macOS.zip",
        "Archive name does not match version",
    )
    with zipfile.ZipFile(archive) as z:
        require(z.testzip() is None, "Corrupt archive")
        entries = [f for f in z.infolist() if not f.is_dir()]
        expected = {"Meteor Edit.app/" + path for path in files}
        require(
            len(entries) == len(expected) and {f.filename for f in entries} == expected,
            "Unexpected archive entries",
        )
        for entry in entries:
            relative = entry.filename.split("/", 1)[1]
            require(
                z.read(entry) == (app / relative).read_bytes(),
                f"Archive mismatch: {relative}",
            )
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    manifest = (archive.parent / "SHA256SUMS.txt").read_text().splitlines()
    require(f"{digest}  {archive.name}" in manifest, "Archive checksum mismatch")
    print(f"SHA-256 {digest}")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        raise SystemExit("Usage: verify-bundle.py APP [ZIP]")
    verify(*(Path(arg) for arg in sys.argv[1:]))
