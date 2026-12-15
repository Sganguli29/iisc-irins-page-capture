import json
from pathlib import Path

manifest = json.loads(Path("manifest.json").read_text(encoding="utf-8"))
verified = [dept for dept in manifest["departments"] if dept["complete"]]

for dept in verified:
    print(dept["department_id"], dept["department_name"], dept["cards_saved"])

print("Expected person records:", sum(dept["cards_saved"] for dept in verified))

import re
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

people = []

for dept in verified:
    source = Path(dept["file"])
    page = BeautifulSoup(source.read_text(encoding="utf-8"), "html.parser")
    cards = page.select("div.fac-card")

    if len(cards) != dept["cards_saved"]:
        raise ValueError(f"{source}: card count has changed. Rebuild the manifest.")

    seen_ids = set()

    for card in cards:
        link = card.select_one("a.fac-name")
        if link is None:
            raise ValueError(f"{source}: a card is missing its profile link.")

        name = link.get("title", "").strip()
        profile_path = urlsplit(link.get("href", "")).path.rstrip("/")
        profile_id = profile_path.rsplit("/", 1)[-1]

        if not name or not profile_id.isdigit():
            raise ValueError(f"{source}: could not read a name or numeric profile ID.")
        if profile_id in seen_ids:
            raise ValueError(f"{source}: duplicate profile ID {profile_id}.")
        seen_ids.add(profile_id)

        designation = card.select_one(".fac-desg")
        orcid_link = card.select_one("a.orcid-badge[href]")
        orcid = None
        if orcid_link:
            match = re.search(r"\d{4}-\d{4}-\d{4}-\d{3}[\dX]", orcid_link["href"])
            if match:
                orcid = match.group()

        people.append({
            "institute": manifest["institute"],
            "department_id": dept["department_id"],
            "department": dept["department_name"],
            "irins_id": int(profile_id),
            "name": name,
            "designation": designation.get_text(" ", strip=True) if designation else None,
            "profile_url": f"https://vidwan.inflibnet.ac.in/profile/{profile_id}",
            "orcid": orcid,
            "vidwan_verified": card.select_one(".vidwan-badge") is not None,
            "source_file": dept["file"],
        })

if not people:
    raise ValueError("No faculty records found to export.")

output = Path("people.jsonl")
temporary = Path("people.jsonl.tmp")

with temporary.open("w", encoding="utf-8") as file:
    for person in people:
        file.write(json.dumps(person, ensure_ascii=False) + "\n")

temporary.replace(output)
print(f"Saved {len(people)} records to {output.resolve()}")