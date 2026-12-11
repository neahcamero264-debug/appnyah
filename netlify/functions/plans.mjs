import { randomUUID } from "node:crypto";
import { getDatabase as getNetlifyDatabase } from "@netlify/database";

const cookieName = "study_planner_session";
const allowedTypes = new Set([
    "Study Session",
    "Quiz",
    "Assignment",
    "Exam",
    "Project",
    "Other"
]);
const allowedPriorities = new Set(["High", "Medium", "Low"]);
const allowedStatuses = new Set(["Pending", "In Progress", "Completed"]);

let databaseClient;

function getDatabase() {
    if (!databaseClient) {
        databaseClient = getNetlifyDatabase();
    }

    return databaseClient;
}

function getSession(request) {
    const cookieHeader = request.headers.get("cookie") || "";
    const cookie = cookieHeader
        .split(";")
        .map(part => part.trim())
        .find(part => part.startsWith(`${cookieName}=`));
    const value = cookie ? cookie.slice(cookieName.length + 1) : "";

    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
        return { ownerId: value, setCookie: null };
    }

    const ownerId = randomUUID();
    return {
        ownerId,
        setCookie: `${cookieName}=${ownerId}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`
    };
}

function jsonResponse(data, status, setCookie) {
    const headers = { "Content-Type": "application/json; charset=utf-8" };

    if (setCookie) {
        headers["Set-Cookie"] = setCookie;
    }

    return new Response(JSON.stringify(data), { status, headers });
}

function validatePlans(plans) {
    if (!Array.isArray(plans) || plans.length > 1000) {
        return false;
    }

    const ids = new Set();
    return plans.every(plan => {
        if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
            return false;
        }

        const valid =
            typeof plan.id === "string" &&
            plan.id.length > 0 &&
            plan.id.length <= 100 &&
            !ids.has(plan.id) &&
            typeof plan.subject === "string" &&
            plan.subject.trim().length > 0 &&
            plan.subject.length <= 60 &&
            typeof plan.task === "string" &&
            plan.task.trim().length > 0 &&
            plan.task.length <= 100 &&
            allowedTypes.has(plan.type) &&
            allowedPriorities.has(plan.priority) &&
            /^\d{4}-\d{2}-\d{2}$/.test(plan.date) &&
            /^\d{2}:\d{2}$/.test(plan.time) &&
            /^\d{2}:\d{2}$/.test(plan.endTime) &&
            allowedStatuses.has(plan.status);

        if (valid) {
            ids.add(plan.id);
        }

        return valid;
    });
}

export default async function handler(request) {
    const { ownerId, setCookie } = getSession(request);

    if (request.method !== "GET" && request.method !== "PUT") {
        return jsonResponse(
            { error: "Method not allowed." },
            405,
            setCookie
        );
    }

    try {
        if (request.method === "GET") {
            const result = await getDatabase().sql`
                SELECT plans FROM study_planner_data WHERE owner_id = ${ownerId}
            `;

            return jsonResponse({
                plans: result[0]?.plans || [],
                hasData: result.length > 0
            }, 200, setCookie);
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return jsonResponse({ error: "Request body must be valid JSON." }, 400, setCookie);
        }

        if (!body || !validatePlans(body.plans)) {
            return jsonResponse({ error: "Invalid plans data." }, 400, setCookie);
        }

        const result = await getDatabase().sql`
            INSERT INTO study_planner_data (owner_id, plans)
            VALUES (${ownerId}, ${JSON.stringify(body.plans)}::jsonb)
            ON CONFLICT (owner_id)
            DO UPDATE SET plans = EXCLUDED.plans, updated_at = now()
            RETURNING plans
        `;

        return jsonResponse({ plans: result[0].plans }, 200, setCookie);
    } catch (error) {
        console.error("Netlify Database request failed:", error);
        return jsonResponse(
            { error: "Database unavailable. Check the Netlify Database setup." },
            500,
            setCookie
        );
    }
}
