#!/usr/bin/env python3
"""Mirror public reference templates for local workbench verification.

Only asset data is mirrored. The generated catalog contains local paths and
selected template metadata; remote task, account, and billing data is omitted.
"""

from __future__ import annotations

import argparse
from collections import Counter
import concurrent.futures
import hashlib
import json
from pathlib import Path, PurePosixPath
import time
from datetime import datetime, timedelta, timezone
import os
from tempfile import NamedTemporaryFile
from urllib.parse import urlparse
from urllib.request import Request, urlopen


PROJECT_ROOT = Path(__file__).resolve().parents[1]
BUILTIN_ROOT = PROJECT_ROOT / "public" / "templates"
API_ROOT = "https://gametoolsapi.toolivaai.com/api/ai-studio/spine"
PAGE_SIZE = 50
ASSET_HOST = "gametoolcdn.toolivaai.com"
TEMPLATE_PREFIX = "/templates/"
REQUEST_HEADERS = {"User-Agent": "AI-Spine-local-reference-sync/1.0"}


def fetch_bytes(url: str) -> bytes:
    """Retry transient public asset failures without increasing concurrency."""
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers=REQUEST_HEADERS), timeout=60) as response:
                return response.read()
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1 + attempt * 2)
    raise AssertionError("unreachable")


def fetch_data(url: str) -> dict:
    envelope = json.loads(fetch_bytes(url))
    if envelope.get("code") != 1 or not isinstance(envelope.get("data"), dict):
        raise ValueError("Reference API returned an unsuccessful response")
    return envelope["data"]


def fetch_catalog() -> list[dict]:
    def page(number):
        return fetch_data(f"{API_ROOT}/templates?page={number}&limit={PAGE_SIZE}&type=all")

    first = page(1)
    total = int(first["total"])
    limit = int(first["limit"])
    if total <= 0 or limit <= 0:
        raise ValueError("Public catalog is empty")
    items = list(first["items"])
    for number in range(2, (total + limit - 1) // limit + 1):
        current = page(number)
        if int(current["page"]) != number or int(current["total"]) != total or int(current["limit"]) != limit:
            raise ValueError("Public catalog changed during pagination. Try again.")
        items.extend(current["items"])
    if len(items) != total or len({str(item["id"]) for item in items}) != total:
        raise ValueError("Public catalog returned missing or duplicate templates. Try again.")
    return items


def safe_relative_path(value: str) -> Path:
    value = value.replace("\\", "/")
    path = PurePosixPath(value)
    if path.is_absolute() or not path.parts or any(part in ("..", ".") for part in path.parts):
        raise ValueError(f"Unsafe asset path: {value!r}")
    return Path(*path.parts)


def asset_path(value: str) -> Path:
    if not value.startswith(TEMPLATE_PREFIX):
        raise ValueError(f"Invalid local asset path: {value!r}")
    return safe_relative_path(value.removeprefix(TEMPLATE_PREFIX))


def valid_hash(data: bytes, expected: str | None) -> bool:
    # Some image records expose a non-SHA256 legacy identifier. Only compare
    # hashes whose format identifies the actual SHA256 checksum.
    if not expected or len(expected) != 64:
        return True
    return hashlib.sha256(data).hexdigest().lower() == expected.lower()


def write_asset(folder: Path, name: str, url: str, expected_hash: str | None, force: bool) -> str:
    source = urlparse(url)
    if source.scheme != "https" or source.hostname != ASSET_HOST:
        raise ValueError(f"Unexpected asset origin for {name}")
    relative = safe_relative_path(name)
    target = folder / relative
    if not force and target.is_file():
        existing = target.read_bytes()
        if existing and len(expected_hash or "") == 64 and valid_hash(existing, expected_hash):
            return relative.as_posix()
    data = fetch_bytes(url)
    if not data or not valid_hash(data, expected_hash):
        raise ValueError(f"Empty asset or checksum mismatch: {name}")
    target.parent.mkdir(parents=True, exist_ok=True)
    write_atomic(target, data)
    return relative.as_posix()


def write_atomic(path: Path, data: bytes) -> None:
    with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        staging = Path(temporary.name)
        try:
            temporary.write(data)
            temporary.close()
            staging.replace(path)
        finally:
            staging.unlink(missing_ok=True)


def localize_name(value: str | dict | None, language: str, fallback: str = "") -> str:
    if isinstance(value, dict):
        return str(value.get(language) or value.get("zh-CN") or value.get("en-US") or fallback)
    return str(value or fallback)


def inspect_atlas(path: Path, folder: Path, texture_files: list[str]) -> tuple[list[str], int]:
    pages: list[str] = []
    region_count = 0
    expect_page = True
    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line:
            expect_page = True
        elif expect_page:
            relative = (path.parent / safe_relative_path(line)).relative_to(folder).as_posix()
            if relative not in texture_files or not (folder / relative).is_file():
                raise ValueError(f"Atlas {path.name} references a missing texture page: {line}")
            pages.append(relative)
            expect_page = False
        elif ":" not in line:
            region_count += 1
    if not pages or not region_count:
        raise ValueError(f"Atlas {path.name} is missing texture pages or regions")
    return pages, region_count


def sync_template(item: dict, output: Path, force: bool) -> tuple[dict, dict]:
    template_id = str(item["id"])
    version_id = str(item["versionId"])
    if not template_id.isdecimal() or not version_id.isdecimal():
        raise ValueError("Invalid public template or version ID")
    detail = fetch_data(f"{API_ROOT}/templates/{template_id}?version_id={version_id}")
    manifest = detail.get("manifest", {})
    relative_folder = f"versions/{template_id}/{version_id}"
    folder = output / relative_folder
    folder.mkdir(parents=True, exist_ok=True)
    by_role: dict[str, list[str]] = {}
    by_url: dict[str, str] = {}
    for asset in detail.get("assets", []):
        role = asset.get("role")
        if role not in {"skeleton", "atlas", "texture", "role"}:
            continue
        name = write_asset(folder, asset["fileName"], asset["url"], asset.get("hash"), force)
        by_role.setdefault(role, []).append(name)
        by_url[asset["url"]] = name
    for required in ("skeleton", "atlas", "texture"):
        if not by_role.get(required):
            raise ValueError(f"Template {template_id} has no {required} asset")
    if len(by_role["skeleton"]) != 1:
        raise ValueError(f"Template {template_id} has multiple skeletons")
    skeleton_file = by_role["skeleton"][0]
    skeleton = json.loads((folder / skeleton_file).read_text(encoding="utf-8-sig"))
    if not isinstance(skeleton.get("bones"), list) or not isinstance(skeleton.get("animations"), dict):
        raise ValueError(f"Template {template_id} is not a Spine JSON skeleton")
    for texture in manifest.get("texturePages", []):
        if not (folder / safe_relative_path(texture)).is_file():
            raise ValueError(f"Template {template_id} is missing atlas page {texture}")
    atlas_checks = []
    for atlas in by_role["atlas"]:
        pages, region_count = inspect_atlas(folder / atlas, folder, by_role["texture"])
        atlas_checks.append({"fileName": atlas, "texturePages": pages, "regionCount": region_count})
    thumbnail_url = item.get("thumbnailUrl")
    thumbnail_file = by_url.get(thumbnail_url)
    if thumbnail_url and not thumbnail_file:
        extension = Path(urlparse(thumbnail_url).path).suffix.lower()
        if extension not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
            extension = ".png"
        thumbnail_file = write_asset(folder, "thumbnail" + extension, thumbnail_url, None, force)
    if not thumbnail_file:
        thumbnail_file = next(iter(by_role.get("role", [])), None)
    if not thumbnail_file:
        raise ValueError(f"Template {template_id} has no thumbnail")
    local_folder = f"{TEMPLATE_PREFIX}{relative_folder}/"
    record = {
        "id": template_id,
        "name": localize_name(detail.get("name") or item.get("name"), "zh-CN", template_id),
        "nameEn": localize_name(detail.get("name") or item.get("name"), "en-US", template_id),
        "type": detail.get("type", item.get("type", "role")),
        "categories": [localize_name(category.get("name"), "zh-CN", category.get("key", ""))
                       for category in detail.get("categories", item.get("categories", []))],
        "spineVersion": skeleton.get("skeleton", {}).get("spine") or manifest.get("spineVersion"),
        "animationCount": len(skeleton["animations"]),
        "partCount": int(manifest.get("attachmentCount", item.get("partCount", 0))),
        "regionCount": sum(atlas["regionCount"] for atlas in atlas_checks),
        "boneCount": len(skeleton["bones"]),
        "versionId": version_id,
        "folder": local_folder,
        "skeletonFile": skeleton_file,
        "atlasFiles": by_role["atlas"],
        "textureFiles": by_role["texture"],
        "thumbnail": local_folder + thumbnail_file,
        "roleFile": next(iter(by_role.get("role", [])), None),
    }
    record = with_catalog_metadata(record, item)
    validate_record(record, output)
    checks = []
    filenames = set(name for names in by_role.values() for name in names) | {thumbnail_file}
    for name in sorted(filenames):
        data = (folder / name).read_bytes()
        source_assets = [asset for asset in detail.get("assets", []) if asset.get("fileName") == name]
        source_hashes = sorted({asset["hash"] for asset in source_assets if len(asset.get("hash", "")) == 64})
        checks.append({
            "fileName": name,
            "roles": sorted(role for role, names in by_role.items() if name in names),
            "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "upstreamSha256Verified": bool(source_hashes),
        })
    return record, {
        "id": template_id,
        "versionId": version_id,
        "type": record["type"],
        "categoryKeys": [category.get("key") for category in detail.get("categories", [])],
        "animations": list(skeleton["animations"]),
        "skins": [skin.get("name") for skin in skeleton.get("skins", [])],
        "atlases": atlas_checks,
        "files": checks,
    }


def validate_record(record: dict, output: Path) -> None:
    folder = output / asset_path(record["folder"])
    files = [record["skeletonFile"], *record["atlasFiles"], *record["textureFiles"]]
    if record["roleFile"]:
        files.append(record["roleFile"])
    for name in files:
        target = folder / safe_relative_path(name)
        if not target.is_file() or target.stat().st_size == 0:
            raise ValueError(f"Missing local asset: {record['id']}/{name}")
    thumbnail = output / asset_path(record["thumbnail"])
    if not thumbnail.is_file() or thumbnail.stat().st_size == 0:
        raise ValueError(f"Missing local thumbnail: {record['id']}")
    serialized = json.dumps(record)
    if "https://" in serialized or "http://" in serialized:
        raise ValueError("Remote asset URL leaked into local catalog")


def with_catalog_metadata(record: dict, item: dict, checks: dict | None = None) -> dict:
    record = dict(record)
    if "categories" in item:
        record["categories"] = [localize_name(category.get("name"), "zh-CN", category.get("key", ""))
                                for category in item["categories"]]
    if isinstance(item.get("creationEnabled"), bool):
        record["creationEnabled"] = item["creationEnabled"]
    if checks and "regionCount" not in record:
        record["regionCount"] = sum(atlas["regionCount"] for atlas in checks["atlases"])
    return record


def read_snapshot(root: Path) -> dict[str, tuple[dict, dict | None]]:
    catalog = root / "catalog.json"
    if not catalog.is_file():
        return {}
    manifest = root / "download-manifest.json"
    checks = {item["id"]: item for item in json.loads(manifest.read_text())["templates"]} if manifest.is_file() else {}
    records = {}
    for item in json.loads(catalog.read_text()):
        try:
            validate_record(item, root)
        except (OSError, ValueError):
            continue
        records[item["id"]] = (item, checks.get(item["id"]))
    return records


def write_json(path: Path, value) -> None:
    write_atomic(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    data_root = Path(os.environ.get("ISPINE_DATA_ROOT") or Path.home() / "Library/Application Support/AI Spine")
    parser.add_argument("--output", type=Path, default=data_root / "reference-templates")
    parser.add_argument("--workers", type=int, choices=range(1, 5), default=4)
    parser.add_argument("--force", action="store_true", help="Refresh files even when an existing version is available")
    args = parser.parse_args()
    output = args.output.expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    items = fetch_catalog()
    available = {**read_snapshot(BUILTIN_ROOT), **read_snapshot(output)}
    results: dict[str, tuple[dict, dict | None]] = {}
    failures = []
    print(f"Public catalog: {len(items)} templates", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
        futures = {}
        for item in items:
            template_id = str(item["id"])
            existing = available.get(template_id)
            if not args.force and existing and str(existing[0]["versionId"]) == str(item["versionId"]):
                record, checks = existing
                results[template_id] = (with_catalog_metadata(record, item, checks), checks)
            else:
                futures[executor.submit(sync_template, item, output, args.force)] = template_id
        for future in concurrent.futures.as_completed(futures):
            template_id = futures[future]
            try:
                record, checks = future.result()
            except Exception as error:
                failures.append(template_id)
                print(f"Template {template_id} could not be verified: {error}", flush=True)
                if template_id in available:
                    results[template_id] = available[template_id]
                continue
            results[template_id] = (record, checks)
            print(f"Verified template {template_id}: {record['name']}", flush=True)
    ordered = {str(item["id"]): results[str(item["id"])] for item in items if str(item["id"]) in results}
    for template_id, (record, checks) in available.items():
        if template_id not in ordered:
            ordered[template_id] = (with_catalog_metadata(record, {}, checks), checks)
    timestamp = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
    write_json(output / "download-manifest.json", {
        "verifiedAt": timestamp,
        "upstreamTemplateCount": len(items),
        "templateCount": len(ordered),
        "failedTemplateIds": failures,
        "templates": [checks for _, checks in ordered.values() if checks],
    })
    write_json(output / "catalog.json", [record for record, _ in ordered.values()])
    type_counts = Counter(record["type"] for record, _ in ordered.values())
    print(f"Local catalog: {len(ordered)} templates {dict(type_counts)}; {len(failures)} failed.", flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
