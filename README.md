# IRINS Page Capture

A standalone browser extension for capturing IRINS faculty lists and department pages with minimal manual intervention, while ensuring that browser verification is handled by a human.

The tool captures rendered HTML pages, validates department-wise faculty counts, generates structured faculty records and packages the results into a single ZIP file.

## 1. Installation

The extension works with Brave and Chrome. Tampermonkey is not required.

1. Download or clone this repository.
2. Open `brave://extensions` or `chrome://extensions`.
3. Enable Developer mode.
4. Click **Load unpacked**.
5. Select the `extension` folder from this repository.
6. Open the IRINS institute homepage.

If the earlier IRINS Tampermonkey script is installed, disable it to avoid duplicate capture panels.

## 2. How to use

1. Open the institute's IRINS homepage.
2. Complete any browser verification manually.
3. Click the **Capture** button.
4. Allow the extension to navigate through the department pages.
5. Once completed, the captured pages and structured data are downloaded as a single ZIP file.

The extension processes departments sequentially and waits for the rendered faculty cards before capturing their HTML.

## 3. Approaches explored

| Approach | Observations |
|---|---|
| Playwright | Encountered browser verification difficulties during testing. |
| Browser HTML-only save | In some cases, Chrome saved the content of an incorrect department. |
| MHTML save | Preserved the correct department contents and faculty cards but produced a larger file. |
| Bookmarklet | Successfully captured rendered HTML but required manual interaction for individual departments. |
| Tampermonkey | Automated department navigation, HTML capture, validation and ZIP generation. |
| Standalone browser extension | Removed the Tampermonkey dependency and retained the one-click capture workflow. |

The earlier bookmarklet and Tampermonkey implementations are retained in the repository to document the development process.

## 4. Testing and results

### Initial department testing

The initial capture workflow was tested on two IIT Madras departments:

| Department | Profiles captured |
|---|---:|
| Electrical Engineering | 75 |
| Computer Science and Engineering | 39 |
| **Total** | **114** |

The extracted profile counts matched the corresponding department counts.

### Testing another institute

The capture interface was also tested on another IRINS institute containing 31 departments to check whether the department detection mechanism could adapt to different institute structures.

The department inventory was successfully detected. Full dataset validation for that institute remains pending.

### Full IIT Madras capture

The earlier full IIT Madras capture successfully generated 683 unique faculty profiles, as reported by the completed local processing pipeline.

The standalone browser extension was subsequently tested in Brave and successfully captured all 18 departments without requiring Tampermonkey.

The latest extension-generated archive is a separate capture, so its exact faculty count should be determined from its saved department pages.

### Additional testing

Testing included:

- Department heading verification.
- Faculty count reconciliation.
- Detection of missing and duplicate department pages.
- Detection of duplicate faculty IDs.
- ZIP archive integrity.
- Interrupted processing and recovery.
- Reconciliation of HTML contents with structured records.

An offline ZIP integrity test confirmed that 19 simulated HTML files were preserved byte for byte during compression and extraction.

A separate local processing pipeline also passed 39 automated offline tests during development.

The standalone extension passed JavaScript syntax and manifest validation checks, followed by successful live testing in Brave.

## 5. Output structure

Each institute capture produces the following structure:

```
iitm/YYYY-MM-DD/
    home.html
    departments/
        <department_id>-<slug>.html
        ...
    manifest.json
    people.jsonl
```

### manifest.json

Records the institute details, capture time, capture method, department inventory, expected faculty counts, actual saved card counts, completeness status and detected problems.

### people.jsonl

Contains one JSON object per faculty card, including:

- Institute
- Department ID
- Department name
- IRINS profile ID
- Researcher name
- Designation
- Profile URL
- ORCID ID, where displayed on IRINS
- Vidwan verification status
- Source HTML file

## 6. Data validation

A department is considered complete when:

- The department heading matches the expected department.
- The homepage department count matches the department page count.
- The number of saved faculty cards matches the displayed count.
- Faculty names and profile IDs are present.
- Profile IDs are unique within the department.

The institute homepage researcher headline and departmental membership totals are treated separately, since they may differ in scope.

## 7. Reduction in manual effort

The conventional method requires manually opening each department, waiting for its contents, saving the page and organising the downloaded files.
For an institute with 18 departments, this can involve 18 department selections and 17 returns to the homepage, excluding individual download prompts.
The extension reduces these repeated actions to one Capture click after opening the institute homepage.
Manual intervention is retained for browser verification and any required download confirmations.
These interaction counts are estimates rather than measured execution times.

## 8. Ground rules and data handling

The tool:

- Leaves browser verification to the human operator.
- Does not use CAPTCHA-solving services or stealth browser plugins.
- Does not spoof browser identities or rotate IP addresses.
- Does not transfer browser cookies to a separate scraper.
- Processes department pages sequentially, at a controlled pace.
- Captures only the institute homepage and department pages.


## 9. Repository structure

```
extension/
    capture.js
    manifest.json
irins-capture.user.js
save-department.js
build_manifest.py
build_people.py
README.md
.gitignore
```

The standalone extension is the final capture implementation. The remaining scripts document earlier approaches and processing experiments.

## 10. Current status

- Standalone browser extension successfully tested on IIT Madras.
- All 18 departments saved during the live extension test.
- Tampermonkey dependency removed.
- One-click department capture implemented.
- HTML, manifest and JSONL export implemented.
- Department-wise validation implemented.
