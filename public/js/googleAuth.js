import { loginWithGoogle, logout, onUserChange } from "./firebase.js";

let currentUser = null;

/** Celé meno prihláseného používateľa (alebo prázdny reťazec). */
export function getUserName() {
    return currentUser && currentUser.displayName ? currentUser.displayName : "";
}

/** E-mail prihláseného používateľa (alebo prázdny reťazec). */
export function getUserEmail() {
    return currentUser && currentUser.email ? currentUser.email : "";
}

const AVATARS_STORAGE_KEY = "potkaniSvetAvatars";

// Uloží profilovku používateľa do localStorage pod jeho menom.
function saveUserAvatar(user) {
    if (!user || !user.displayName || !user.photoURL) return;
    try {
        const avatars = JSON.parse(localStorage.getItem(AVATARS_STORAGE_KEY) || "{}");
        avatars[user.displayName.trim()] = user.photoURL;
        localStorage.setItem(AVATARS_STORAGE_KEY, JSON.stringify(avatars));
    } catch (e) {
        console.error("Chyba pri ukladaní avatara:", e);
    }
}

/** Vráti URL Google profilovky pre daného autora (ak existuje), inak prázdny reťazec. */
export function getAvatarForAuthor(authorName) {
    if (!authorName) return "";
    const trimmed = authorName.trim();

    if (currentUser && currentUser.displayName === trimmed && currentUser.photoURL) {
        return currentUser.photoURL;
    }

    try {
        const avatars = JSON.parse(localStorage.getItem(AVATARS_STORAGE_KEY) || "{}");
        return avatars[trimmed] || "";
    } catch {
        return "";
    }
}

/** Ak je používateľ prihlásený, doplní jeho meno do polí autora (články, komentáre, názory) a e-mail do názorov. */
export function fillAuthorFields() {
    const name = getUserName();
    const email = getUserEmail();

    ["author", "cauthor", "fname"].forEach(id => {
        const input = document.getElementById(id);
        if (input && name) {
            input.value = name;
        }
    });

    const emailInput = document.getElementById("femail");
    if (emailInput && email) {
        emailInput.value = email;
    }
}

// Aktualizuje menu podľa toho, či je používateľ prihlásený.
function updateMenu() {
    const loginBtn = document.getElementById("btn-login");
    const userBox = document.getElementById("auth-user");
    const nameElm = document.getElementById("auth-name");   
    const avatarElm = document.getElementById("auth-avatar");
    if (!loginBtn || !userBox || !nameElm) return;

    const name = getUserName();
    loginBtn.hidden = Boolean(currentUser);
    userBox.hidden = !currentUser;
    nameElm.textContent = name;
    nameElm.title = name;

    if (avatarElm) {
        if (currentUser && currentUser.photoURL) {
            avatarElm.innerHTML = `<img src="${currentUser.photoURL}" alt="Profilovka" class="w-100 h-100 object-fit-cover" referrerpolicy="no-referrer">`;
        } else if (currentUser) {
            avatarElm.innerHTML = `<i class="bi bi-person-fill" aria-hidden="true"></i>`;
        } else {
            avatarElm.innerHTML = "";
        }
    }
}

/** Prepojí tlačidlá v menu s prihlasovaním a sleduje zmenu prihláseného používateľa. */
export function initAuth() {
    const loginBtn = document.getElementById("btn-login");
    const logoutBtn = document.getElementById("btn-logout");

    if (loginBtn) {
        loginBtn.addEventListener("click", async () => {
            try {
                await loginWithGoogle();
            } catch (e) {
                if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
                console.error("Prihlásenie zlyhalo:", e);
                alert("Prihlásenie sa nepodarilo. Skús to znova.");
            }
        });
    }

    if (logoutBtn) {
        logoutBtn.addEventListener("click", async () => {
            try {
                await logout();
            } catch (e) {
                console.error("Odhlásenie zlyhalo:", e);
            }
        });
    }

    onUserChange(user => {
        const previousName = getUserName();
        const previousEmail = getUserEmail();
        currentUser = user;
        updateMenu();

        if (user) {
            saveUserAvatar(user);
            fillAuthorFields();
        } else {
            ["author", "cauthor", "fname"].forEach(id => {
                const input = document.getElementById(id);
                if (input && previousName && input.value === previousName) {
                    input.value = "";
                }
            });
            const emailInput = document.getElementById("femail");
            if (emailInput && previousEmail && emailInput.value === previousEmail) {
                emailInput.value = "";
            }
        }
    });
}