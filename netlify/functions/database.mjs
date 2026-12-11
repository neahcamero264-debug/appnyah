import { createHash, randomBytes } from "node:crypto";
import { getDatabase as getNetlifyDatabase } from "@netlify/database";

export const sessionCookieName = "study_planner_session";

let databaseClient;

export function getDatabase() {
    if (!databaseClient) {
        databaseClient = getNetlifyDatabase();
    }

    return databaseClient;
}

export function getCookieValue(request, name = sessionCookieName) {
    const cookieHeader = request.headers.get("cookie") || "";
    const cookie = cookieHeader
        .split(";")
        .map(part => part.trim())
        .find(part => part.startsWith(`${name}=`));

    return cookie ? cookie.slice(name.length + 1) : "";
}

function hashSessionToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

export async function getAuthenticatedUser(request) {
    const token = getCookieValue(request);

    if (!/^[0-9a-f]{64}$/i.test(token)) {
        return null;
    }

    const result = await getDatabase().sql`
        SELECT users.id, users.username
        FROM study_planner_sessions AS sessions
        JOIN study_planner_users AS users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ${hashSessionToken(token)}
            AND sessions.expires_at > now()
    `;

    return result[0] || null;
}

export async function createSession(userId) {
    const token = randomBytes(32).toString("hex");

    await getDatabase().sql`
        INSERT INTO study_planner_sessions (token_hash, user_id, expires_at)
        VALUES (${hashSessionToken(token)}, ${userId}, now() + interval '30 days')
    `;

    return `${sessionCookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`;
}

export async function deleteSession(request) {
    const token = getCookieValue(request);

    if (/^[0-9a-f]{64}$/i.test(token)) {
        await getDatabase().sql`
            DELETE FROM study_planner_sessions
            WHERE token_hash = ${hashSessionToken(token)}
        `;
    }
}
