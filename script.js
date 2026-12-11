
// ==========================================
// STUDENT STUDY PLANNER
// ==========================================

const STORAGE_KEY = "studyBloomPlans";

let plans = [];
let plansReady = false;
let saveQueue = Promise.resolve();
let currentUser = null;
let authMode = "login";

let reminderSettings = JSON.parse(
    localStorage.getItem("studyBloomReminders") ||
    '{"enabled":false,"minutes":15}'
);

// ELEMENTS
const planForm = document.getElementById("planForm");
const planModal = document.getElementById("planModal");
const planTable = document.getElementById("planTable");

const searchInput = document.getElementById("searchInput");
const subjectFilter = document.getElementById("subjectFilter");
const dateFilter = document.getElementById("dateFilter");
const sortFilter = document.getElementById("sortFilter");

const reminderToggle = document.getElementById("reminderToggle");
const reminderMinutes = document.getElementById("reminderMinutes");
const reminderMessage = document.getElementById("reminderMessage");
const storageStatus = document.getElementById("storageStatus");
const accountButton = document.getElementById("accountButton");
const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const authUsername = document.getElementById("authUsername");
const authPassword = document.getElementById("authPassword");
const authError = document.getElementById("authError");
const authSubmitButton = document.getElementById("authSubmitButton");
const authModeToggle = document.getElementById("authModeToggle");

const today = getLocalDate();

document.getElementById("todayDate").textContent =
    new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
    });

// ==========================================
// DATE HELPERS
// ==========================================

function getLocalDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);

    return new Date(year, month - 1, day).toLocaleDateString(
        "en-US",
        {
            month: "short",
            day: "numeric",
            year: "numeric"
        }
    );
}

function getPlanDateTime(plan, time = plan.time) {
    const [year, month, day] = plan.date.split("-").map(Number);
    const [hours, minutes] = time.split(":").map(Number);

    return new Date(year, month - 1, day, hours, minutes);
}

function getMinutes(time) {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
}

function isOverdue(plan) {
    return plan.status !== "Completed" &&
        getPlanDateTime(plan, plan.endTime) < new Date();
}

function getUrgency(plan) {
    if (plan.status === "Completed") return 999999;

    const difference = getPlanDateTime(plan) - new Date();

    const priorityWeight = {
        High: 0,
        Medium: 100000000,
        Low: 200000000
    };

    return difference + priorityWeight[plan.priority];
}

// ==========================================
// SAVE DATA
// ==========================================

function showStorageStatus(message) {
    storageStatus.textContent = message;
    storageStatus.classList.toggle("hidden", !message);
}

async function requestApi(path, method, body) {
    const response = await fetch(path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined
    });

    const responseText = await response.text();
    let result;

    try {
        result = responseText ? JSON.parse(responseText) : {};
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok) {
        throw new Error(result.error || `Request failed (${response.status}).`);
    }

    return result;
}

function requestPlans(method, body) {
    return requestApi("/api/plans", method, body);
}

function updateAccountButton() {
    accountButton.textContent = currentUser ? "Sign out" : "Log in";
    accountButton.title = currentUser
        ? `Signed in as ${currentUser.username}`
        : "Log in or create an account to sync your study plans";
}

function setAuthMode(mode) {
    authMode = mode;
    document.getElementById("authTitle").textContent =
        mode === "login" ? "Welcome back 🌿" : "Create your account 🌱";
    document.getElementById("authDescription").textContent =
        mode === "login"
            ? "Log in to access your study plans."
            : "Create an account to sync your study plans across devices.";
    authSubmitButton.textContent = mode === "login" ? "Log in" : "Create account";
    authModeToggle.textContent =
        mode === "login" ? "Create an account" : "Already have an account?";
    authPassword.autocomplete =
        mode === "login" ? "current-password" : "new-password";
    authError.classList.add("hidden");
    authError.textContent = "";
}

function openAuthModal() {
    authForm.reset();
    setAuthMode("login");
    authModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    authUsername.focus();
}

function closeAuthModal() {
    authModal.classList.add("hidden");
    document.body.style.overflow = "";
}

authModal.addEventListener("click", event => {
    if (event.target === authModal) {
        closeAuthModal();
    }
});

document.getElementById("authCloseButton").addEventListener("click", closeAuthModal);
authModeToggle.addEventListener("click", () => {
    setAuthMode(authMode === "login" ? "register" : "login");
});

accountButton.addEventListener("click", async () => {
    if (!currentUser) {
        openAuthModal();
        return;
    }

    accountButton.disabled = true;
    try {
        await saveQueue;
        await requestApi("/api/auth", "DELETE");
        currentUser = null;
        updateAccountButton();
        plansReady = false;
        await initializePlans();
        renderAll();
    } catch (error) {
        console.error("Could not sign out:", error);
        showStorageStatus("Could not sign out. Please check your connection and try again.");
    } finally {
        accountButton.disabled = false;
    }
});

authForm.addEventListener("submit", async event => {
    event.preventDefault();
    authError.textContent = "";
    authError.classList.add("hidden");
    authSubmitButton.disabled = true;
    authModeToggle.disabled = true;
    let authenticationCompleted = false;

    try {
        await saveQueue;
        const result = await requestApi("/api/auth", "POST", {
            action: authMode,
            username: authUsername.value,
            password: authPassword.value
        });

        currentUser = result.user;
        updateAccountButton();
        closeAuthModal();
        authenticationCompleted = true;
        plansReady = false;
        await initializePlans();
        renderAll();
    } catch (error) {
        if (authenticationCompleted) {
            console.error("Could not load plans after signing in:", error);
            showStorageStatus("You are signed in, but your plans could not be loaded. Please reload.");
        } else {
            authError.textContent = error.message;
            authError.classList.remove("hidden");
        }
    } finally {
        authSubmitButton.disabled = false;
        authModeToggle.disabled = false;
    }
});

async function initializePlans() {
    showStorageStatus("Connecting to your planner...");

    const legacyPlans = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    const result = await requestPlans("GET");

    plans = result.plans;

    if (!result.hasData && legacyPlans.length > 0) {
        const migrated = await requestPlans("PUT", { plans: legacyPlans });
        plans = migrated.plans;
    }

    localStorage.removeItem(STORAGE_KEY);
    plansReady = true;
    showStorageStatus("");
}

function saveAll() {
    renderAll();

    const snapshot = JSON.stringify(plans);
    saveQueue = saveQueue.then(async () => {
        const result = await requestPlans("PUT", {
            plans: JSON.parse(snapshot)
        });
        plans = result.plans;
        renderAll();
        showStorageStatus("");
    }).catch(error => {
        console.error("Could not save plans to PostgreSQL:", error);
        showStorageStatus(
            "Your changes could not be saved to the database. Check your connection and try again."
        );
        alert("Your plans were not saved. Please check your connection and try again.");
    });
}

// ==========================================
// MODAL
// ==========================================

function openModal(id = null) {
    if (!plansReady) return;

    planForm.reset();
    document.getElementById("planId").value = "";
    document.getElementById("modalTitle").textContent =
        "Create a Study Plan 🌱";

    document.getElementById("planDate").value = today;
    document.getElementById("planTime").value = "09:00";
    document.getElementById("endTime").value = "10:00";
    document.getElementById("status").value = "Pending";
    document.getElementById("priority").value = "Medium";
    document.getElementById("recurrence").value = "none";

    if (id) {
        const plan = plans.find(item => item.id === id);

        if (!plan) return;

        document.getElementById("planId").value = plan.id;
        document.getElementById("subject").value = plan.subject;
        document.getElementById("task").value = plan.task;
        document.getElementById("type").value = plan.type;
        document.getElementById("priority").value = plan.priority;
        document.getElementById("planDate").value = plan.date;
        document.getElementById("planTime").value = plan.time;
        document.getElementById("endTime").value = plan.endTime;
        document.getElementById("status").value = plan.status;

        document.getElementById("recurrence").value = "none";
        document.getElementById("modalTitle").textContent =
            "Edit Your Study Plan ✏️";
    }

    planModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
}

function closeModal() {
    planModal.classList.add("hidden");
    document.body.style.overflow = "";
}

planModal.addEventListener("click", function(event) {
    if (event.target === planModal) {
        closeModal();
    }
});

document.addEventListener("keydown", function(event) {
    if (event.key === "Escape") {
        closeModal();
        closeAuthModal();
    }
});

// ==========================================
// SCHEDULE OVERLAP DETECTION
// ==========================================

function hasOverlap(newPlan, ignoredId = null) {
    return plans.filter(plan => {
        if (plan.id === ignoredId) return false;
        if (plan.date !== newPlan.date) return false;
        if (plan.status === "Completed") return false;

        const startA = getMinutes(newPlan.time);
        const endA = getMinutes(newPlan.endTime);

        const startB = getMinutes(plan.time);
        const endB = getMinutes(plan.endTime);

        return startA < endB && endA > startB;
    });
}

// ==========================================
// ADD AND EDIT PLANS
// ==========================================

planForm.addEventListener("submit", function(event) {
    event.preventDefault();

    const id = document.getElementById("planId").value;

    const newPlan = {
        id: id || crypto.randomUUID(),
        subject: document.getElementById("subject").value.trim(),
        task: document.getElementById("task").value.trim(),
        type: document.getElementById("type").value,
        priority: document.getElementById("priority").value,
        date: document.getElementById("planDate").value,
        time: document.getElementById("planTime").value,
        endTime: document.getElementById("endTime").value,
        status: document.getElementById("status").value
    };

    if (!newPlan.subject || !newPlan.task ||
        !newPlan.date || !newPlan.time || !newPlan.endTime) {
        alert("Please complete all required fields.");
        return;
    }

    if (getMinutes(newPlan.endTime) <= getMinutes(newPlan.time)) {
        alert("End time must be later than start time.");
        return;
    }

    const conflicts = hasOverlap(newPlan, id || null);

    if (conflicts.length > 0) {
        const names = conflicts.map(p => p.task).join(", ");

        const proceed = confirm(
            `⚠️ Schedule Conflict Detected!\n\n` +
            `Your new plan overlaps with: ${names}\n\n` +
            `Do you still want to save this plan?`
        );

        if (!proceed) return;
    }

    if (id) {
        const index = plans.findIndex(plan => plan.id === id);

        if (index !== -1) {
            plans[index] = {
                ...plans[index],
                ...newPlan
            };
        }
    } else {
        plans.push(newPlan);

        const recurrence =
            document.getElementById("recurrence").value;

        if (recurrence !== "none") {
            const repetitions =
                recurrence === "daily" ? 6 : 3;

            const interval =
                recurrence === "daily" ? 1 : 7;

            let conflictsInSeries = 0;

            for (let i = 1; i <= repetitions; i++) {
                const nextDate = new Date(
                    newPlan.date + "T12:00:00"
                );

                nextDate.setDate(
                    nextDate.getDate() + interval * i
                );

                const repeatedPlan = {
                    ...newPlan,
                    id: crypto.randomUUID(),
                    date: getLocalDate(nextDate)
                };

                if (hasOverlap(repeatedPlan).length > 0) {
                    conflictsInSeries++;
                }

                plans.push(repeatedPlan);
            }

            if (conflictsInSeries > 0) {
                alert(
                    `${conflictsInSeries} recurring session(s) ` +
                    `overlap with existing plans. Please review your schedule.`
                );
            }
        }
    }

    saveAll();
    closeModal();
});

// ==========================================
// DELETE PLAN
// ==========================================

function deletePlan(id) {
    const plan = plans.find(item => item.id === id);

    if (!plan) return;

    if (confirm(`Delete "${plan.task}"?`)) {
        plans = plans.filter(item => item.id !== id);
        saveAll();
    }
}

// ==========================================
// CHANGE STATUS
// ==========================================

function changeStatus(id, status) {
    const plan = plans.find(item => item.id === id);

    if (!plan) return;

    plan.status = status;
    saveAll();
}

// ==========================================
// DISPLAY PLANS
// ==========================================

function renderPlans() {
    let filtered = [...plans];

    const search = searchInput.value.toLowerCase().trim();
    const selectedSubject = subjectFilter.value;
    const selectedDate = dateFilter.value;

    // SEARCH
    filtered = filtered.filter(plan =>
        plan.subject.toLowerCase().includes(search) ||
        plan.task.toLowerCase().includes(search) ||
        plan.type.toLowerCase().includes(search)
    );

    // SUBJECT FILTER
    if (selectedSubject) {
        filtered = filtered.filter(plan =>
            plan.subject === selectedSubject
        );
    }

    // DATE FILTER
    if (selectedDate === "today") {
        filtered = filtered.filter(plan =>
            plan.date === today
        );
    }

    if (selectedDate === "week") {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);
        const endDate = getLocalDate(nextWeek);

        filtered = filtered.filter(plan =>
            plan.date >= today && plan.date <= endDate
        );
    }

    if (selectedDate === "overdue") {
        filtered = filtered.filter(plan => isOverdue(plan));
    }

    // SORT
    switch (sortFilter.value) {
        case "urgency":
            filtered.sort((a, b) =>
                getUrgency(a) - getUrgency(b)
            );
            break;

        case "date":
            filtered.sort((a, b) =>
                getPlanDateTime(a) - getPlanDateTime(b)
            );
            break;

        case "subject":
            filtered.sort((a, b) =>
                a.subject.localeCompare(b.subject)
            );
            break;

        case "status":
            filtered.sort((a, b) =>
                a.status.localeCompare(b.status)
            );
            break;
    }

    planTable.innerHTML = "";

    document.getElementById("emptyPlans").classList.toggle(
        "hidden",
        filtered.length !== 0
    );

    filtered.forEach(plan => {
        const row = document.createElement("tr");

        const dateDisplay = isOverdue(plan)
            ? `<span class="overdue-text">Overdue</span><br>`
            : "";

        const safeStatus = plan.status.replace(/\s+/g, "-");

        row.innerHTML = `
            <td>
                <div class="task-name">${escapeHTML(plan.task)}</div>
                <div class="task-subject">${escapeHTML(plan.subject)}</div>
            </td>
            <td>${escapeHTML(plan.type)}</td>
            <td>
                ${dateDisplay}
                ${formatDate(plan.date)}<br>
                <small>${formatTime(plan.time)} - ${formatTime(plan.endTime)}</small>
            </td>
            <td>
                <span class="priority ${plan.priority}">
                    ${plan.priority}
                </span>
            </td>
            <td>
                <select class="status-select" aria-label="Change status for ${escapeHTML(plan.task)}"
                    onchange="changeStatus('${plan.id}', this.value)">
                    <option value="Pending" ${plan.status === "Pending" ? "selected" : ""}>Pending</option>
                    <option value="In Progress" ${plan.status === "In Progress" ? "selected" : ""}>In Progress</option>
                    <option value="Completed" ${plan.status === "Completed" ? "selected" : ""}>Completed</option>
                </select>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="action-btn" onclick="openModal('${plan.id}')" title="Edit">✏️</button>
                    <button class="action-btn delete-btn" onclick="deletePlan('${plan.id}')" title="Delete">🗑️</button>
                </div>
            </td>
        `;

        planTable.appendChild(row);
    });
}

function formatTime(time) {
    const [hour, minute] = time.split(":").map(Number);

    const date = new Date();
    date.setHours(hour, minute);

    return date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit"
    });
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// ==========================================
// SUBJECT FILTER OPTIONS
// ==========================================

function renderSubjects() {
    const previous = subjectFilter.value;

    const subjects = [
        ...new Set(plans.map(plan => plan.subject))
    ].sort();

    subjectFilter.innerHTML =
        '<option value="">All Subjects</option>';

    subjects.forEach(subject => {
        const option = document.createElement("option");
        option.value = subject;
        option.textContent = subject;
        subjectFilter.appendChild(option);
    });

    subjectFilter.value = subjects.includes(previous) ? previous : "";
}

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

function renderStats() {
    const total = plans.length;

    const completed = plans.filter(
        p => p.status === "Completed"
    ).length;

    const pending = plans.filter(
        p => p.status !== "Completed"
    ).length;

    const percentage = total === 0
        ? 0
        : Math.round((completed / total) * 100);

    document.getElementById("totalPlans").textContent = total;
    document.getElementById("pendingPlans").textContent = pending;
    document.getElementById("completedPlans").textContent = completed;

    document.getElementById("progressPercent").textContent =
        percentage + "%";

    document.getElementById("circlePercent").textContent =
        percentage + "%";

    document.getElementById("progressCircle").style.background =
        `conic-gradient(var(--green) ${percentage}%, #e9eee5 ${percentage}%)`;

    document.getElementById("summaryCompleted").textContent =
        completed;

    document.getElementById("summarySessions").textContent =
        plans.filter(p => p.type === "Study Session").length;

    document.getElementById("summaryRemaining").textContent =
        pending;

    document.getElementById("summaryRate").textContent =
        percentage + "%";

    const motivation = document.getElementById("motivation");

    if (total === 0) {
        motivation.textContent =
            "Every task starts with one small step! 🌱";
    } else if (percentage === 100) {
        motivation.textContent =
            "Amazing! You've completed all your plans! 🎉";
    } else if (percentage >= 75) {
        motivation.textContent =
            "You're doing great! Keep growing! 🌻";
    } else if (percentage >= 40) {
        motivation.textContent =
            "Keep going! You're making progress! 🌿";
    } else {
        motivation.textContent =
            "One task at a time. You can do it! 💚";
    }
}

// ==========================================
// UPCOMING TASKS
// ==========================================

function renderUpcoming() {
    const upcomingList =
        document.getElementById("upcomingList");

    upcomingList.innerHTML = "";

    const upcoming = plans
        .filter(plan =>
            plan.status !== "Completed" &&
            getPlanDateTime(plan, plan.endTime) >= new Date()
        )
        .sort((a, b) =>
            getPlanDateTime(a) - getPlanDateTime(b)
        )
        .slice(0, 5);

    if (upcoming.length === 0) {
        upcomingList.innerHTML = `
            <div class="empty-state">
                🌱
                <p>No upcoming tasks yet.</p>
            </div>
        `;
        return;
    }

    const icons = {
        "Study Session": "📚",
        "Assignment": "📝",
        "Exam": "📖",
        "Project": "🎨",
        "Other": "📌"
    };

    upcoming.forEach(plan => {
        const item = document.createElement("div");

        item.className = "upcoming-item";

        item.innerHTML = `
            <div class="upcoming-icon">
                ${icons[plan.type] || "📌"}
            </div>
            <div class="upcoming-info">
                <h4>${escapeHTML(plan.task)}</h4>
                <p>
                    ${escapeHTML(plan.subject)} •
                    ${formatDate(plan.date)} •
                    ${formatTime(plan.time)}
                </p>
            </div>
        `;

        upcomingList.appendChild(item);
    });
}

// ==========================================
// SCHEDULE CONFLICT WARNING
// ==========================================

function renderOverlapWarnings() {
    const warning = document.getElementById("overlapWarning");
    const conflicts = [];

    const activePlans = plans
        .filter(p => p.status !== "Completed")
        .sort((a, b) =>
            getPlanDateTime(a) - getPlanDateTime(b)
        );

    for (let i = 0; i < activePlans.length; i++) {
        for (let j = i + 1; j < activePlans.length; j++) {
            const a = activePlans[i];
            const b = activePlans[j];

            if (a.date !== b.date) break;

            if (
                getMinutes(a.time) < getMinutes(b.endTime) &&
                getMinutes(a.endTime) > getMinutes(b.time)
            ) {
                conflicts.push(
                    `${a.task} and ${b.task} on ${formatDate(a.date)}`
                );
            }
        }
    }

    if (conflicts.length > 0) {
        warning.classList.remove("hidden");
        warning.innerHTML =
            "⚠️ <strong>Schedule overlaps detected!</strong><br>" +
            conflicts.map(escapeHTML).join("<br>");
    } else {
        warning.classList.add("hidden");
        warning.textContent = "";
    }
}

// ==========================================
// RENDER EVERYTHING
// ==========================================

function renderAll() {
    renderSubjects();
    renderPlans();
    renderStats();
    renderUpcoming();
    renderOverlapWarnings();
}

// ==========================================
// FILTER EVENTS
// ==========================================

searchInput.addEventListener("input", renderPlans);
subjectFilter.addEventListener("change", renderPlans);
dateFilter.addEventListener("change", renderPlans);
sortFilter.addEventListener("change", renderPlans);

// ==========================================
// REMINDER SETTINGS
// ==========================================

function loadReminderSettings() {
    reminderToggle.checked = reminderSettings.enabled;
    reminderMinutes.value = String(reminderSettings.minutes);
}

document.getElementById("saveReminder").addEventListener(
    "click",
    async function() {
        reminderSettings.enabled = reminderToggle.checked;
        reminderSettings.minutes = Number(reminderMinutes.value);

        if (
            reminderSettings.enabled &&
            !("Notification" in window)
        ) {
            reminderSettings.enabled = false;
            reminderToggle.checked = false;

            reminderMessage.textContent =
                "Notifications are not supported in this browser.";
            return;
        }

        if (
            reminderSettings.enabled &&
            Notification.permission !== "granted"
        ) {
            const permission = await Notification.requestPermission();

            if (permission !== "granted") {
                reminderSettings.enabled = false;
                reminderToggle.checked = false;

                reminderMessage.textContent =
                    "Please allow notifications in your browser settings.";
                return;
            }
        }

        localStorage.setItem(
            "studyBloomReminders",
            JSON.stringify(reminderSettings)
        );

        reminderMessage.textContent =
            reminderSettings.enabled
                ? "Your reminders are now enabled! 🌿"
                : "Your reminders are turned off.";

        checkReminders();
    }
);

// ==========================================
// BROWSER NOTIFICATIONS
// ==========================================

function checkReminders() {
    if (
        !reminderSettings.enabled ||
        !("Notification" in window) ||
        Notification.permission !== "granted"
    ) return;

    const now = new Date();

    plans.forEach(plan => {
        if (plan.status === "Completed") return;

        const start = getPlanDateTime(plan);
        const difference = start - now;

        const reminderWindow =
            reminderSettings.minutes * 60 * 1000;

        if (difference <= reminderWindow && difference > 0) {
            const reminderKey =
                `studyReminder_${plan.id}_${plan.date}`;

            if (!sessionStorage.getItem(reminderKey)) {
                new Notification("StudyBloom Reminder 🌱", {
                    body: `${plan.task} (${plan.subject}) starts at ${formatTime(plan.time)}.`,
                    tag: reminderKey
                });

                sessionStorage.setItem(reminderKey, "sent");
            }
        }
    });
}

// Check every 30 seconds while the page is open.
setInterval(checkReminders, 30000);

document.getElementById("notificationButton").addEventListener(
    "click",
    async function() {
        if (!("Notification" in window)) {
            alert("Your browser does not support notifications.");
            return;
        }

        const permission = await Notification.requestPermission();

        if (permission === "granted") {
            reminderMessage.textContent =
                "Browser notifications are allowed. Configure your reminders below.";
            alert("Notifications enabled! 🌿");
        } else {
            alert("Please allow notifications in your browser settings.");
        }
    }
);

// ==========================================
// START WEBSITE
// ==========================================

requestApi("/api/auth", "GET")
    .then(result => {
        currentUser = result.user;
        updateAccountButton();
        return initializePlans();
    })
    .then(() => {
        loadReminderSettings();
        renderAll();
        checkReminders();
    })
    .catch(error => {
        console.error("Could not load plans from PostgreSQL:", error);
        showStorageStatus(
            "Could not connect to your planner database. Check the Netlify Database setup, then reload."
        );
    });
