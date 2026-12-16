
// ==UserScript==
// @name         IRINS Capture Assistant
// @namespace    irins-capture
// @version      0.6
// @description  Validate, save and track IRINS pages
// @match        https://*.irins.org/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const PROGRESS_KEY = "irins-progress";
    const MAPPING_KEY = "irins-departments";
    const AUTO_SAVE_KEY = "irins-auto-save";

    const institute = location.hostname.split(".")[0];

    // ==========================================
    // 1. STORAGE
    // ==========================================

    function getProgress() {
        try {
            return JSON.parse(
                localStorage.getItem(PROGRESS_KEY) || "{}"
            );
        } catch (error) {
            console.error("Progress storage error:", error);
            return {};
        }
    }

    function markRequested(filename) {
        const progress = getProgress();

        progress[filename] = {
            requested_at: new Date().toISOString()
        };

        localStorage.setItem(
            PROGRESS_KEY,
            JSON.stringify(progress)
        );
    }

    function isAutoSaveEnabled() {
        return localStorage.getItem(AUTO_SAVE_KEY) === "true";
    }

    function setAutoSave(enabled) {
        localStorage.setItem(
            AUTO_SAVE_KEY,
            String(enabled)
        );
    }

    // ==========================================
    // 2. FILENAME GENERATION
    // ==========================================

    function slug(name) {
        return name.toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
    }

    // ==========================================
    // 3. SAVE CLEAN HTML
    // ==========================================

    function saveHTML(filename) {

        const clone = document.documentElement.cloneNode(true);

        clone.querySelectorAll(
            "[data-irins-capture-ui]"
        ).forEach(element => element.remove());

        clone.querySelectorAll(
            "[data-irins-capture-status]"
        ).forEach(element => {
            element.removeAttribute(
                "data-irins-capture-status"
            );
        });

        const html = "<!DOCTYPE html>\n" + clone.outerHTML;

        const blob = new Blob([html], {
            type: "text/html;charset=utf-8"
        });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = filename;

        document.body.appendChild(link);

        link.click();

        link.remove();

        markRequested(filename);

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 1000);

        console.log("Download requested:", filename);
    }

    // ==========================================
    // 4. CREATE BUTTONS
    // ==========================================

    function createButton(id, label, bottom, background) {

        document.getElementById(id)?.remove();

        const button = document.createElement("button");

        button.id = id;
        button.type = "button";
        button.textContent = label;

        button.setAttribute(
            "data-irins-capture-ui", "true"
        );

        Object.assign(button.style, {
            position: "fixed",
            bottom: bottom,
            right: "20px",
            zIndex: "99999",
            padding: "12px 20px",
            background: background,
            color: "white",
            border: "none",
            borderRadius: "6px",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: "bold",
            boxShadow: "0 2px 8px rgba(0,0,0,0.2)"
        });

        document.body.appendChild(button);

        return button;
    }

    // ==========================================
    // 5. AUTO SAVE TOGGLE
    // ==========================================

    function createAutoSaveButton(bottom, onChange) {

        const button = createButton(
            "irins-autosave-button",
            "Auto Save",
            bottom,
            "#475569"
        );

        function update() {

            const enabled = isAutoSaveEnabled();

            button.textContent = enabled
                ? "Auto Save: ON"
                : "Auto Save: OFF";

            button.style.background = enabled
                ? "#16a34a"
                : "#475569";
        }

        button.addEventListener("click", () => {

            setAutoSave(!isAutoSaveEnabled());

            update();

            console.log(
                "Auto Save:",
                isAutoSaveEnabled() ? "ON" : "OFF"
            );

            if (onChange) onChange();
        });

        window.addEventListener("pageshow", update);
        window.addEventListener("focus", update);

        window.addEventListener("storage", event => {
            if (
                event.key === AUTO_SAVE_KEY ||
                event.key === null
            ) {
                update();
            }
        });

        update();

        return button;
    }

    // ==========================================
    // 6. DEPARTMENT OUTLINE STYLES
    // ==========================================

    function addCaptureStyles() {

        document.getElementById(
            "irins-capture-style"
        )?.remove();

        const style = document.createElement("style");

        style.id = "irins-capture-style";

        style.setAttribute(
            "data-irins-capture-ui", "true"
        );

        style.textContent = `
            form.dept-card-form[data-irins-capture-status="requested"] {
                outline: 3px solid #16a34a !important;
                outline-offset: 2px !important;
            }

            form.dept-card-form[data-irins-capture-status="pending"] {
                outline: 3px solid #f59e0b !important;
                outline-offset: 2px !important;
            }
        `;

        document.head.appendChild(style);
    }

    // ==========================================
    // 7. HOME PAGE DETECTION
    // ==========================================

    const departments = document.querySelectorAll(
        "form.dept-card-form"
    );

    if (departments.length > 0) {

        console.log("Institute:", institute);
        console.log("Page type: HOME");

        const mapping = {};

        departments.forEach(form => {

            const id = form.querySelector(
                'input[name="department_id"]'
            )?.value;

            const name = form.querySelector(
                'input[name="department_name"]'
            )?.value;

            const count = form.querySelector(
                ".dept-num"
            )?.getAttribute("data-count");

            if (
                id &&
                name &&
                count != null &&
                count.trim() !== "" &&
                Number.isInteger(Number(count)) &&
                Number(count) >= 0
            ) {
                mapping[slug(name)] = {
                    id: id,
                    name: name,
                    count: Number(count)
                };
            }
        });

        if (
            Object.keys(mapping).length !== departments.length
        ) {
            console.error(
                "Department mapping incomplete. Capture stopped."
            );

            return;
        }

        sessionStorage.setItem(
            MAPPING_KEY,
            JSON.stringify(mapping)
        );

        addCaptureStyles();

        // ======================================
        // 8. HOME PAGE CONTROLS
        // ======================================

        const saveButton = createButton(
            "irins-save-button",
            "Save Home HTML",
            "20px",
            "#176b3a"
        );

        saveButton.addEventListener("click", () => {

            saveHTML("home.html");

            updateProgressUI();
        });

        const resetButton = createButton(
            "irins-reset-button",
            "Start New Capture",
            "70px",
            "#475569"
        );

        resetButton.addEventListener("click", () => {

            const confirmed = confirm(
                "Reset capture progress for " +
                institute +
                "? Downloaded files will not be deleted."
            );

            if (!confirmed) return;

            localStorage.removeItem(PROGRESS_KEY);

            updateProgressUI();

            console.log("Capture progress reset.");
        });

        createAutoSaveButton("120px");

        // ======================================
        // 9. UPDATE PROGRESS
        // ======================================

        function updateProgressUI() {

            const currentProgress = getProgress();

            let requestedCount = 0;

            const report = [];

            document.querySelectorAll(
                "form.dept-card-form"
            ).forEach(form => {

                const id = form.querySelector(
                    'input[name="department_id"]'
                )?.value;

                const name = form.querySelector(
                    'input[name="department_name"]'
                )?.value;

                if (!id || !name) return;

                const filename =
                    `${id}-${slug(name)}.html`;

                const requested = Boolean(
                    currentProgress[filename]
                );

                if (requested) requestedCount++;

                form.setAttribute(
                    "data-irins-capture-status",
                    requested ? "requested" : "pending"
                );

                report.push({
                    ID: id,
                    Department: name,
                    Faculty: mapping[slug(name)]?.count,
                    Status: requested
                        ? "Requested"
                        : "Pending"
                });
            });

            saveButton.textContent =
                `Save Home HTML | ${requestedCount}/${departments.length} requested`;

            console.log(
                "Capture progress:",
                `${requestedCount}/${departments.length}`
            );

            console.table(report);
        }

        updateProgressUI();

        window.addEventListener(
            "pageshow",
            updateProgressUI
        );

        window.addEventListener(
            "focus",
            updateProgressUI
        );

        document.addEventListener(
            "visibilitychange",
            () => {
                if (!document.hidden) {
                    updateProgressUI();
                }
            }
        );

        window.addEventListener(
            "storage",
            event => {
                if (
                    event.key === PROGRESS_KEY ||
                    event.key === null
                ) {
                    updateProgressUI();
                }
            }
        );

        return;
    }

    // ==========================================
    // 10. DEPARTMENT PAGE DETECTION
    // ==========================================

    const totalElement = document.querySelector(
        "#facultyTotalCount"
    );

    if (!totalElement) {

        console.warn(
            "Unrecognised page. No action taken."
        );

        return;
    }

    const heading = document.querySelector("h1");

    const name = heading?.textContent.trim()
        .replace(/\s*[-–—]\s*IRINS\s*$/i, "");

    if (!name) {
        console.warn("Department heading missing.");
        return;
    }

    const mapping = JSON.parse(
        sessionStorage.getItem(MAPPING_KEY) || "{}"
    );

    const department = mapping[slug(name)];

    if (!department) {

        console.warn(
            "Department not mapped. Open home page first."
        );

        return;
    }

    // ==========================================
    // 11. THREE-WAY VALIDATION
    // ==========================================

    function validateDepartment() {

        const countElement = document.querySelector(
            "#facultyTotalCount"
        );

        const expected = parseInt(
            countElement?.textContent || "",
            10
        );

        const actual = document.querySelectorAll(
            "div.fac-card"
        ).length;

        console.log("Institute:", institute);
        console.log("Department:", name);
        console.log("Department ID:", department.id);
        console.log("Home count:", department.count);
        console.log("Department count:", expected);
        console.log("Actual cards:", actual);

        if (
            !Number.isInteger(expected) ||
            expected < 0 ||
            department.count !== expected ||
            expected !== actual
        ) {
            console.warn("Validation: FAIL");
            return false;
        }

        console.log("Validation: PASS");

        return true;
    }

    if (!validateDepartment()) return;

    const filename =
        `${department.id}-${slug(name)}.html`;

    // ==========================================
    // 12. MANUAL SAVE BUTTON
    // ==========================================

    const saveButton = createButton(
        "irins-save-button",
        "Save Department HTML",
        "20px",
        "#176b3a"
    );

    function updateDepartmentButton() {

        const progress = getProgress();

        if (progress[filename]) {

            saveButton.textContent =
                "Download Requested | Save Again";

            saveButton.style.background = "#16a34a";

        } else {

            saveButton.textContent =
                "Save Department HTML";

            saveButton.style.background = "#176b3a";
        }
    }

    saveButton.addEventListener("click", () => {

        if (!validateDepartment()) {

            alert(
                "Faculty count mismatch. Download cancelled."
            );

            return;
        }

        saveHTML(filename);

        updateDepartmentButton();
    });

    // ==========================================
    // 13. AUTOMATIC SAVE
    // ==========================================

    let autoSaveTimer = null;

    function scheduleAutoSave() {

        clearTimeout(autoSaveTimer);

        if (!isAutoSaveEnabled()) return;

        if (getProgress()[filename]) {

            console.log(
                "Auto Save skipped: already requested."
            );

            return;
        }

        autoSaveTimer = setTimeout(() => {

            if (!isAutoSaveEnabled()) return;

            if (document.hidden) return;

            if (getProgress()[filename]) return;

            if (!validateDepartment()) {

                console.warn(
                    "Auto Save cancelled: validation failed."
                );

                return;
            }

            console.log("Auto Save:", filename);

            saveHTML(filename);

            updateDepartmentButton();

        }, 1500);
    }

    createAutoSaveButton("70px", scheduleAutoSave);

    updateDepartmentButton();

    scheduleAutoSave();

    window.addEventListener("pagehide", () => {
        clearTimeout(autoSaveTimer);
    });

    window.addEventListener("pageshow", () => {
        updateDepartmentButton();
        scheduleAutoSave();
    });

    window.addEventListener("focus", () => {
        updateDepartmentButton();
    });

})();
