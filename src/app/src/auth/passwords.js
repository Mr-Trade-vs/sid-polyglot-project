const argon2 = require("argon2");
const bcrypt = require("bcryptjs");

async function hashPassword(password) {
    return argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1
    });
}

async function verifyPassword(password, encodedHash) {
    if (typeof encodedHash !== "string") return false;
    try {
        if (encodedHash.startsWith("$argon2id$")) return await argon2.verify(encodedHash, password);
        if (/^\$2[aby]\$/.test(encodedHash)) return await bcrypt.compare(password, encodedHash);
    } catch {
        return false;
    }
    return false;
}

module.exports = { hashPassword, verifyPassword };
