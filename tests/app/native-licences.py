"""Compare the notices in the app with the build tools and files that went into it."""

import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

NATIVE = "public/native-licences.json"
# https://sqlite.org/releaselog/3_50_1.html
SQLITE = b"b77dc5e0f596d2140d9ac682b2893ff65d3a4140aa86067a3efebe29dc914c95"


def capacitor_notices(folder, terms, apache):
    # Some files in Capacitor have their own authors and terms.
    src = folder / "capacitor/src/main/java"
    found = set()
    for file in src.rglob("*.java"):
        for line in file.read_text().splitlines():
            notice = line.strip(" /*\t")
            if notice.lower().startswith("copyright "):
                if file.name not in terms or notice not in terms:
                    raise ValueError(f"Missing notice for {file.name}")
                found.add(file.name)
    if found != {"AndroidProtocolHandler.java", "FileUtils.java",
                 "UriMatcher.java", "WebViewLocalServer.java"}:
        raise ValueError(f"Review the source notices in Capacitor: {found}")
    chromium = Path("scripts/licences/chromium.txt").read_text()
    if chromium not in terms or apache not in terms:
        raise ValueError("Missing Chromium or Apache terms in Capacitor")


def check(text, packages, apache=None):
    data = json.loads(text)
    seen = set()
    for part in data["parts"]:
        name = part["name"]
        identity = (name, part["version"])
        if identity in seen:
            raise ValueError(f"Two entries for {identity}")
        seen.add(identity)
        terms = data["texts"][part["text"]]
        if name.startswith("@"):
            folder = Path("node_modules") / name
            original = (folder / "LICENSE").read_text()
            if name == "@capacitor/android":
                if not terms.startswith(original) or part["licence"] != "MIT, Apache-2.0, BSD-3-Clause":
                    raise ValueError("Check the terms for Capacitor on Android.")
                capacitor_notices(folder, terms, apache)
            elif terms != original:
                raise ValueError(f"Check the text for {name}")
        elif name == "SQLite":
            if "public domain" not in terms:
                raise ValueError("Check the terms for SQLite")
        elif part["licence"] != "Apache-2.0" or terms.strip() != apache:
            raise ValueError(f"Check the terms for {name}")
    if seen != packages:
        raise ValueError(f"Missing: {packages - seen}. Extra: {seen - packages}.")
    print("Checked", len(seen), "native packages and their versions.")


def npm(folder):
    package = json.loads((folder / "package.json").read_text())
    return package["name"], package["version"]


def check_maven(name, version):
    # Some modules use only Gradle metadata. Read the terms in a Maven POM
    # whenever Gradle has downloaded one for this exact package.
    home = Path(os.getenv("GRADLE_USER_HOME", Path.home() / ".gradle"))
    folder = home / "caches/modules-2/files-2.1" / Path(*name.split(":")) / version
    for pom in folder.glob("*/*.pom"):
        for entry in ET.parse(pom).findall("./{*}licenses/{*}license"):
            terms = " ".join(entry.itertext()).lower()
            if "apache" not in terms or "2.0" not in terms:
                raise ValueError(f"Review the licence of {name} {version}.")


def iphone(app, log):
    # Xcode reports the full graph, including dependencies of local packages.
    section = log.split("Resolved source packages:\n", 1)[1].split("\n\n", 1)[0]
    packages = set()
    for line in section.strip().splitlines():
        name, path = line.strip().split(": ", 1)
        if not path.endswith(" @ local"):
            raise ValueError(f"Check the new Swift package {name}.")
        folder = Path(path.removesuffix(" @ local")).resolve()
        if folder != Path("ios/App/CapApp-SPM").resolve():
            packages.add(npm(folder))
    if not packages:
        raise ValueError("Xcode listed no native packages.")
    check((app / NATIVE).read_text(), packages)


def android(app, log):
    # Read Gradle's dependency tree independently of the task that wrote the file.
    packages = set()
    for line in log.splitlines():
        if " (c)" in line:  # A constraint does not add a package.
            continue
        item = re.search(r"--- ([\w.-]+:[\w.-]+):([^ ]+)(?: -> ([^ ]+))?", line)
        if item:
            name, version, chosen = item.groups()
            packages.add((name, chosen or version))
        project = re.search(r"--- project '?:([\w-]+)", line)
        if project:
            name = project[1].replace("capacitor-", "@capacitor/", 1)
            packages.add(npm(Path("node_modules") / name))

    # A Kotlin library may point to its Android or JVM package of the same version.
    def variants(name, version):
        return {(name + suffix, version) for suffix in ("-android", "-jvm")}

    packages = {part for part in packages if not variants(*part) & packages}
    packages = {part for part in packages if not part[0].endswith("-bom")}
    for name, version in packages:
        if not name.startswith("@"):
            check_maven(name, version)
    with ZipFile(app) as zip_file:
        bundle = app.suffix == ".aab"
        assets = "base/assets/" if bundle else "assets/"
        meta = "base/root/META-INF/" if bundle else "META-INF/"
        libraries = [n for n in zip_file.namelist() if n.endswith("/libsqliteJni.so")]
        if not libraries or any(SQLITE not in zip_file.read(n) for n in libraries):
            raise ValueError("Check the SQLite version and source in each library.")
        packages.add(("SQLite", "3.50.1"))
        markers = [n for n in zip_file.namelist() if n.startswith(meta + "androidx.") and n.endswith(".version")]
        if not markers:
            raise ValueError("Found no AndroidX version files.")
        for path in markers:
            name = path[len(meta):-len(".version")].replace("_", ":", 1)
            version = zip_file.read(path).decode().strip()
            # Google's core-runtime-2.2.0.aar puts this Gradle expression in
            # classes.jar. Require that exact release in both package lists.
            if name == "androidx.arch.core:core-runtime" and version == (
                "task ':arch:core:core-runtime:writeVersionFile' property 'version'"
            ):
                version = "2.2.0"
            if not ({(name, version)} | variants(name, version)) & packages:
                raise ValueError(f"Check the version in {path}: {version}")
        apache = zip_file.read(meta + "androidx/annotation/annotation/LICENSE.txt")
        check(zip_file.read(assets + NATIVE), packages, apache.decode().strip())


file = Path(sys.argv[1])
test = iphone if file.is_dir() else android
test(file, Path(sys.argv[2]).read_text())
