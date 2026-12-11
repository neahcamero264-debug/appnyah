import {
    randomBytes,
    randomUUID,
    scrypt as scryptCallback,
    timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import {
    createSession,
    deleteSession,
    getAuthenticatedUser,
    getCookieValue,
    getDatabase,
    sessionCookieName
} from "./database.mjs";

const scrypt = promisify(scryptCallback);
const usernamePattern = /^[a-z0-9_]{3,32}$/;
const anonymousOwnerPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonResponse(data, status, setCookie) {
    const headers = {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8"
    };

    if (setCookie) {
        headers["Set-Cookie"] = setCookie;
    }

    return new Response(JSON.stringify(data), { status, headers });
}

async function hashPassword(password) {
    const salt = randomBytes(16).toString("hex");
    const hash = await scrypt(password, salt, 64);
    return `${salt}:${hash.toString("hex")}`;
}

async function verifyPassword(password, passwordHash) {
    const [salt, expectedHex] = passwordHash.split(":");

    if (!/^[0-9a-f]{32}$/i.test(salt) || !/^[0-9a-f]{128}$/i.test(expectedHex)) {
        return false;
    }

    const expected = Buffer.from(expectedHex, "hex");
    const actual = await scrypt(password, salt, expected.length);
    return timingSafeEqual(actual, expected);
}

async function transferAnonymousPlans(request, userId) {
    const anonymousOwnerId = getCookieValue(request);

    if (!anonymousOwnerPattern.test(anonymousOwnerId)) {
        return;
    }

    const transferred = await getDatabase().sql`
        INSERT INTO study_planner_data (owner_id, plans)
        SELECT ${userId}, plans
        FROM study_planner_data
        WHERE owner_id = ${anonymousOwnerId}::uuid
        ON CONFLICT (owner_id) DO NOTHING
        RETURNING owner_id
    `;

    if (transferred.length > 0) {
        await getDatabase().sql`
            DELETE FROM study_planner_data
            WHERE owner_id = ${anonymousOwnerId}::uuid
        `;
    }
}

async function readJson(request) {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export default async function handler(request) {
    if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE") {
        return jsonResponse({ error: "Method not allowed." }, 405);
    }

    try {
        if (request.method === "GET") {
            const user = await getAuthenticatedUser(request);
            return jsonResponse({ authenticated: Boolean(user), user }, 200);
        }

        if (request.method === "DELETE") {
            await deleteSession(request);
            return jsonResponse(
                { authenticated: false },
                200,
                `${sessionCookieName}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
            );
        }

        const body = await readJson(request);
        if (!body || (body.action !== "login" && body.action !== "register")) {
            return jsonResponse({ error: "Invalid authentication request." }, 400);
        }

        const username = typeof body.username === "string"
            ? body.username.trim().toLowerCase()
            : "";
        const password = typeof body.password === "string" ? body.password : "";

        if (!usernamePattern.test(username)) {
            return jsonResponse(
                { error: "Username must be 3–32 letters, numbers, or underscores." },
                400
            );
        }

        if (password.length < 8 || password.length > 128) {
            return jsonResponse({ error: "Password must be between 8 and 128 characters." }, 400);
        }

        let user;

        if (body.action === "register") {
            try {
                const passwordHash = await hashPassword(password);
                const result = await getDatabase().sql`
                    INSERT INTO study_planner_users (id, username, password_hash)
                    VALUES (${randomUUID()}, ${username}, ${passwordHash})
                    RETURNING id, username
                `;
                user = result[0];
            } catch (error) {
                if (error.code === "23505") {
                    return jsonResponse({ error: "That username is already taken." }, 409);
                }

                throw error;
            }

            await transferAnonymousPlans(request, user.id);
        } else {
            const result = await getDatabase().sql`
                SELECT id, username, password_hash
                FROM study_planner_users
                WHERE username = ${username}
            `;
            const existingUser = result[0];

            if (!existingUser) {
                const dummyHash = `${"0".repeat(32)}:${"0".repeat(128)}`;
                await verifyPassword(password, dummyHash);
                return jsonResponse({ error: "Username or password is incorrect." }, 401);
            }

            if (!await verifyPassword(password, existingUser.password_hash)) {
                return jsonResponse({ error: "Username or password is incorrect." }, 401);
            }

            user = { id: existingUser.id, username: existingUser.username };
        }

        const setCookie = await createSession(user.id);
        return jsonResponse({ authenticated: true, user }, 200, setCookie);
    } catch (error) {
        console.error("Authentication request failed:", error);
        return jsonResponse({ error: "Authentication service unavailable. Please try again." }, 500);
    }
}
