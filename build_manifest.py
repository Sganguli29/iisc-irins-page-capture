import json
import re
from pathlib import Path

from bs4 import BeautifulSoup


def read_html(path):
    return BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")


def read_count(text):
    match = re.search(r"\d[\d,]*", text)
    if match is None:
        raise ValueError(f"Could not read a count from {text!r}")
    return int(match.group().replace(",", ""))


def normalise_name(text):
    return " ".join(text.split()).casefold()


home = read_html(Path("home.html"))
tiles = home.select("form.dept-card-form")
if not tiles:
    raise ValueError("No department tiles found. Check that home.html is the institute home page.")

departments = []
problems = []

for tile in tiles:
    dept_id = int(tile.select_one('input[name="department_id"]')["value"])
    name = tile.select_one('input[name="department_name"]')["value"].strip()
    expected = read_count(tile.select_one(".dept-num")["data-count"])

    entry = {
        "department_id": dept_id,
        "department_name": name,
        "file": None,
        "count_on_home_page": expected,
        "count_on_department_page": None,
        "cards_saved": None,
        "complete": False,
    }
    departments.append(entry)

    files = sorted(Path("departments").glob(f"{dept_id}-*.html"))
    if len(files) != 1:
        issue = "missing HTML file" if not files else "multiple HTML files with this ID"
        problems.append(f"{name}: {issue}")
        continue

    path = files[0]
    entry["file"] = path.as_posix()
    page = read_html(path)
    heading = page.select_one("h1")
    total = page.select_one("#facultyTotalCount")

    if heading is None or total is None:
        problems.append(f"{name}: missing department heading or profile total")
        continue

    title = heading.get_text(" ", strip=True)
    title = re.sub(r"\s*[-–—]\s*IRINS\s*$", "", title, flags=re.IGNORECASE)
    try:
        reported = read_count(total.get_text(" ", strip=True))
    except ValueError as error:
        problems.append(f"{name}: {error}")
        continue

    saved = len(page.select("div.fac-card"))
    entry["count_on_department_page"] = reported
    entry["cards_saved"] = saved

    if normalise_name(title) != normalise_name(name):
        problems.append(f"{name}: saved page heading says {title!r}")
    elif expected != reported or reported != saved:
        problems.append(f"{name}: home={expected}, department={reported}, cards={saved}")
    else:
        entry["complete"] = True

manifest_path = Path("manifest.json")
manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
manifest.update({
    "institute": "iitm",
    "irins_url": "https://iitm.irins.org/",
    "method": "bookmarklet",
    "departments": departments,
    "problems": problems,
})

temp_path = Path("manifest.json.tmp")
temp_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
temp_path.replace(manifest_path)

complete = sum(entry["complete"] for entry in departments)
print(f"{complete} of {len(departments)} departments complete.")
for problem in problems:
    print("-", problem)